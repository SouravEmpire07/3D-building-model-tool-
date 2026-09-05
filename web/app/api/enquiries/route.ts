import { createHmac } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import type { Database, EnquiryKind } from '@/types/db';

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
