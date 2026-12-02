import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import {
  ACTING_COMPANY_COOKIE, actingCompanyCookieOptions, isUuid,
} from '@/lib/acting-company';

/**
 * Enter or leave a company as platform staff (scoped support access).
 *
 * Body: { companyId: string } to enter, { companyId: null } to leave.
 *
 * No service role here: the caller's own session is enough, and staff RLS
 * already sees every company. The cookie is httpOnly, so nothing in the
 * browser can read or write it — only this route does, after the checks below.
 */
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const companyId: unknown = body.companyId;

  // ── Leaving ────────────────────────────────────────────────────────────
  // Decided BEFORE the staff check, on purpose. Clearing the cookie can only
  // ever narrow a session, so refusing it has no security value and one real
  // cost: the exit control in the company admin is the single way back, and it
  // must not be the thing that fails. Anyone signed in may drop the cookie —
  // including a member who somehow carries a stale one (requireMember() already
  // ignores it for them, but it should not linger either).
  if (companyId === null || companyId === undefined || companyId === '') {
    const res = NextResponse.json({ ok: true, company: null });
    res.cookies.set(ACTING_COMPANY_COOKIE, '', { ...actingCompanyCookieOptions(), maxAge: 0 });
    return res;
  }

  // ── Entering ───────────────────────────────────────────────────────────
  // Active platform staff only — checked against the CALLER's row, never a claim in the body.
  const { data: me } = await db
    .from('members').select('company_id,is_active,must_change_password').eq('id', user.id).maybeSingle();
  if (!me?.is_active || me.must_change_password || me.company_id !== null) {
    return NextResponse.json({ error: 'Only platform staff can act as a company.' }, { status: 403 });
  }

  if (!isUuid(companyId)) {
    return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });
  }

  const { data: company } = await db
    .from('companies').select('id,slug,name').eq('id', companyId).maybeSingle();
  if (!company) return NextResponse.json({ error: 'Company not found.' }, { status: 404 });

  const res = NextResponse.json({ ok: true, company });
  res.cookies.set(ACTING_COMPANY_COOKIE, company.id, actingCompanyCookieOptions());
  return res;
}
