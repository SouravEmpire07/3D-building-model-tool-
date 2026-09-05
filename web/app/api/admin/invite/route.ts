import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import type { Database } from '@/types/db';

/**
 * Invite a member. Service role, because creating an auth user needs it.
 *
 * The invitee is created WITHOUT a password and sets their own through the
 * existing /admin/forgot-password flow — this route never handles one, and
 * there is no invite-acceptance page to build or secure.
 *
 * Only a company owner (or platform staff) may invite, and only into their own
 * company. That is checked here against the CALLER's session, never against a
 * company id sent by the browser.
 */
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const { data: me } = await caller
    .from('members').select('company_id, is_owner, is_active').eq('id', user.id).maybeSingle();
  if (!me?.is_active) return NextResponse.json({ error: 'Not permitted.' }, { status: 403 });

  const isStaff = me.company_id === null;
  if (!isStaff && !me.is_owner) {
    return NextResponse.json({ error: 'Only the account owner can invite people.' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? '').trim().toLowerCase();
  const fullName = body.fullName ? String(body.fullName).trim() : null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }

  // A company owner can only ever invite into their OWN company.
  const companyId = isStaff ? String(body.companyId ?? '') : me.company_id!;
  if (!companyId) return NextResponse.json({ error: 'Choose a company.' }, { status: 400 });

  const admin = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
  let authId = list?.users?.find((u) => u.email?.toLowerCase() === email)?.id;

  if (!authId) {
    const { data: created, error } = await admin.auth.admin.createUser({
      email, email_confirm: true,
    });
    if (error || !created?.user) {
      return NextResponse.json({ error: error?.message ?? 'Could not create the account.' }, { status: 500 });
    }
    authId = created.user.id;
  }

  const { error: memberErr } = await admin.from('members').upsert({
    id: authId,
    company_id: companyId,
    email,
    full_name: fullName,
    is_owner: false,
    is_active: true,
    otp_bypass: false,
  });
  if (memberErr) return NextResponse.json({ error: memberErr.message }, { status: 500 });

  return NextResponse.json({ ok: true, memberId: authId });
}
