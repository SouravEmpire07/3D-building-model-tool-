import { createHmac } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { enquiryLookupFailed, validateEnquiryTarget, type EnquiryTargetRows } from '@/lib/enquiry-target';
import type { Database, EnquiryKind, ProjectKind } from '@/types/db';
import type { OfficeStatus } from '@/types/office';

/**
 * The ONLY way a public enquiry reaches the database.
 *
 * There is deliberately no anon INSERT policy on `enquiries`: an unauthenticated
 * writer would otherwise be able to fill the table. This route holds the service
 * role, so every field is validated here and nowhere else.
 */

export const runtime = 'nodejs';

const KINDS: EnquiryKind[] = ['callback', 'site_visit', 'unit_enquiry'];

/** Per-IP ceiling over a rolling window, counted in submission_events. */
const WINDOW_MINUTES = 60;
const MAX_PER_WINDOW = 6;

function ipHash(req: NextRequest): string {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';
  // Hashed, not stored raw — the guard needs to compare, not to identify.
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'dev';
  return createHmac('sha256', secret).update(ip).digest('hex').slice(0, 40);
}

function admin() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });
  }

  const name = String(body.name ?? '').trim();
  const phone = String(body.phone ?? '').trim();
  const kind = String(body.kind ?? 'unit_enquiry') as EnquiryKind;
  const companyId = String(body.companyId ?? '');
  const projectId = body.projectId ? String(body.projectId) : null;
  const unitId = body.unitId ? String(body.unitId) : null;
  const note = body.note ? String(body.note).trim().slice(0, 500) : null;

  if (name.length < 2 || name.length > 80) {
    return NextResponse.json({ error: 'Please enter your name.' }, { status: 400 });
  }
  if (!/^[\d+][\d\s-]{7,17}$/.test(phone)) {
    return NextResponse.json({ error: 'Please enter a valid phone number.' }, { status: 400 });
  }
  if (!KINDS.includes(kind) || !companyId) {
    return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });
  }

  const db = admin();
  const hash = ipHash(req);
  const since = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString();

  const { count } = await db
    .from('submission_events')
    .select('id', { count: 'exact', head: true })
    .eq('ip_hash', hash)
    .gte('created_at', since);

  if ((count ?? 0) >= MAX_PER_WINDOW) {
    return NextResponse.json(
      { error: 'Too many enquiries from this connection. Please try again later.' },
      { status: 429 },
    );
  }

  // The company must exist and be real; never trust an id from the browser.
  const { data: company } = await db
    .from('companies').select('id').eq('id', companyId).maybeSingle();
  if (!company) {
    return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });
  }

  // The project and unit too: published, this company's, and (for an office
  // unit) open for enquiries. Rules in lib/enquiry-target.ts.
  const [projectRes, publicRes, unitRes, officeRes] = await Promise.all([
    projectId ? db.from('projects').select('id,company_id,kind').eq('id', projectId).maybeSingle() : null,
    projectId ? db.rpc('project_is_public' as never, { p_project: projectId } as never) : null,
    unitId ? db.from('units').select('id,project_id').eq('id', unitId).maybeSingle() : null,
    unitId ? db.from('office_units').select('office_status').eq('unit_id', unitId).maybeSingle() : null,
  ]);
  if (enquiryLookupFailed([projectRes?.error, publicRes?.error, unitRes?.error, officeRes?.error])) {
    return NextResponse.json({ error: 'Could not save that. Please try again.' }, { status: 500 });
  }
  const p = projectRes?.data as { id: string; company_id: string; kind: ProjectKind } | null | undefined;
  const u = unitRes?.data as { id: string; project_id: string } | null | undefined;
  const o = officeRes?.data as { office_status: OfficeStatus } | null | undefined;
  const rows: EnquiryTargetRows = {
    project: p ? { ...p, is_public: (publicRes?.data as unknown) === true } : null,
    unit: u ? { ...u, office_status: o?.office_status ?? null } : null,
  };
  if (!validateEnquiryTarget({ companyId, projectId, unitId }, rows)) {
    return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });
  }

  const { error } = await db.from('enquiries').insert({
    company_id: companyId,
    project_id: projectId,
    unit_id: unitId,
    kind,
    name,
    phone,
    note,
  });

  if (error) {
    return NextResponse.json({ error: 'Could not save that. Please try again.' }, { status: 500 });
  }

  await db.from('submission_events').insert({ kind, ip_hash: hash, phone });

  return NextResponse.json({ ok: true });
}
