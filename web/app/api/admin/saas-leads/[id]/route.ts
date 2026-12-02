import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/acting-company';
import { SAAS_LEAD_STATUSES } from '@/types/db';
import type { Database, SaasLead, SaasLeadStatus } from '@/types/db';

/**
 * One BookSFT sales lead — OUR prospects from the marketing site
 * (`public.saas_leads`), not a tenant's buyers (`public.enquiries`, which has
 * its own route next door). Nothing here is company-scoped.
 *
 * Service role, deliberately. `saas_leads` has RLS on and no policy that admits
 * anon or a member, and PostgREST answers a filtered-away write with 204 — a
 * browser-client update or delete therefore reports success and changes
 * nothing. Verified against the live database: an anon DELETE and an anon PATCH
 * both returned 204 while the row stayed exactly as it was.
 *
 * Authorisation is the caller's OWN member row, never anything the browser
 * sends: active platform staff only (`company_id IS NULL`). A company member —
 * including one whose staff colleague is acting inside their company — has no
 * business reading or editing our own pipeline.
 */
export const runtime = 'nodejs';

const NOTES_MAX = 4000;

function serviceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

/** The caller must be active platform staff. Returns a response to send, or null. */
async function refuseUnlessStaff(): Promise<NextResponse | null> {
  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const { data: me } = await caller
    .from('members').select('company_id,is_active,must_change_password').eq('id', user.id).maybeSingle();
  if (!me?.is_active || me.must_change_password || me.company_id !== null) {
    return NextResponse.json({ error: 'Not permitted.' }, { status: 403 });
  }
  return null;
}

/** True when Postgres refused because the column isn't in the schema yet. */
function columnMissing(
  error: { code?: string; message?: string } | null,
  column: string,
): boolean {
  if (!error) return false;
  // PGRST204: unknown column in the payload. 42703: undefined_column from PG.
  const known = error.code === 'PGRST204' || error.code === '42703';
  return known && (error.message ?? '').includes(column);
}

/**
 * Update a lead: status, notes, and the company it became.
 *
 * Body — every field optional, at least one required:
 *   status                'new' | 'contacted' | 'won' | 'lost' | 'converted'
 *   notes                 string | null   (trimmed; empty becomes null)
 *   converted_company_id  uuid | null     (must be a company that exists)
 *
 * Supplying `converted_company_id` without a `status` implies 'converted' — a
 * lead linked to a company but still sitting in the pipeline as "new" is a
 * contradiction the list would have to render somehow.
 *
 * Replies { ok: true, lead, linked }. `linked` is false when the link could not
 * be stored because `saas_leads.converted_company_id` does not exist yet; the
 * status change is still applied, so the lead leaves the open list either way.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });

  const refusal = await refuseUnlessStaff();
  if (refusal) return refusal;

  const body: Record<string, unknown> = await req.json().catch(() => ({}));

  let status: SaasLeadStatus | undefined;
  if (body.status !== undefined) {
    if (!SAAS_LEAD_STATUSES.includes(body.status as SaasLeadStatus)) {
      return NextResponse.json({ error: 'That is not a lead status.' }, { status: 400 });
    }
    status = body.status as SaasLeadStatus;
  }

  let notes: string | null | undefined;
  if (body.notes !== undefined) {
    if (body.notes === null) notes = null;
    else if (typeof body.notes !== 'string') {
      return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });
    } else {
      const trimmed = body.notes.trim();
      if (trimmed.length > NOTES_MAX) {
        return NextResponse.json({ error: 'That note is too long.' }, { status: 400 });
      }
      notes = trimmed || null;
    }
  }

  let companyId: string | null | undefined;
  if (body.converted_company_id !== undefined) {
    if (body.converted_company_id === null) companyId = null;
    else if (!isUuid(body.converted_company_id)) {
      return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });
    } else companyId = body.converted_company_id;
  }

  if (status === undefined && notes === undefined && companyId === undefined) {
    return NextResponse.json({ error: 'Nothing to change.' }, { status: 400 });
  }

  const admin = serviceClient();

  const { data: existing } = await admin
    .from('saas_leads').select('id').eq('id', id).maybeSingle();
  if (!existing) {
    return NextResponse.json({ error: 'That lead no longer exists.' }, { status: 404 });
  }

  if (companyId) {
    const { data: company } = await admin
      .from('companies').select('id').eq('id', companyId).maybeSingle();
    if (!company) {
      return NextResponse.json({ error: 'That company no longer exists.' }, { status: 400 });
    }
    if (status === undefined) status = 'converted';
  }

  const patch: Partial<SaasLead> = {};
  if (status !== undefined) patch.status = status;
  if (notes !== undefined) patch.notes = notes;
  if (companyId !== undefined) patch.converted_company_id = companyId;

  let linked = companyId !== undefined;
  let { data, error } = await admin
    .from('saas_leads')
    .update(patch)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error && columnMissing(error, 'converted_company_id')) {
    // The migration has not landed. Apply everything else rather than losing
    // the status change with it, and say so in the reply.
    linked = false;
    const rest: Partial<SaasLead> = {};
    if (status !== undefined) rest.status = status;
    if (notes !== undefined) rest.notes = notes;
    if (Object.keys(rest).length === 0) {
      return NextResponse.json({
        ok: true, linked: false, lead: null,
        warning: 'saas_leads.converted_company_id does not exist yet — the link was not stored.',
      });
    }
    ({ data, error } = await admin
      .from('saas_leads').update(rest).eq('id', id).select('*').maybeSingle());
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    ok: true,
    linked,
    lead: data ?? null,
    ...(companyId !== undefined && !linked
      ? { warning: 'saas_leads.converted_company_id does not exist yet — the link was not stored.' }
      : {}),
  });
}

/** Remove a lead for good. There is no archive; the row is gone. */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });

  const refusal = await refuseUnlessStaff();
  if (refusal) return refusal;

  const admin = serviceClient();
  const { data: existing } = await admin
    .from('saas_leads').select('id').eq('id', id).maybeSingle();
  if (!existing) {
    return NextResponse.json({ error: 'That lead no longer exists.' }, { status: 404 });
  }

  const { error } = await admin.from('saas_leads').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
