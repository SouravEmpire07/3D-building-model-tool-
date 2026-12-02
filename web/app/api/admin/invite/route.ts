import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { generatePassword, PASSWORD_MIN } from '@/lib/password';
import { createServerClient } from '@/lib/supabase/server';
import { canAddMember } from '@/lib/limits';
import type { Database } from '@/types/db';

/**
 * Add a member. Service role, because creating an auth user needs it.
 *
 * The app sends NO email — there is no SMTP anywhere in this product — so an
 * invitee cannot be handed a link. They get a temporary password instead: this
 * route mints one (or takes the one the inviter typed), returns it ONCE for the
 * inviter to pass on, and sets `must_change_password` so it cannot be kept.
 *
 * Only a company owner (or platform staff) may invite, and only into their own
 * company. That is checked against the CALLER's session, never against a
 * company id sent by the browser.
 *
 * The member cap is enforced here AND by `private.enforce_member_limit()` in
 * the database. The trigger is the real gate — a company owner can write
 * `members` directly through RLS — but the check here is what produces a
 * sentence instead of a Postgres error, and it runs before an auth user is
 * created, so a refused invite leaves nothing behind.
 */
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const { data: me } = await caller
    .from('members').select('company_id, is_owner, is_active, must_change_password').eq('id', user.id).maybeSingle();
  if (!me?.is_active || me.must_change_password) return NextResponse.json({ error: 'Not permitted.' }, { status: 403 });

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

  const chosen = body.password ? String(body.password) : '';
  if (chosen && chosen.length < PASSWORD_MIN) {
    return NextResponse.json(
      { error: `A password must be at least ${PASSWORD_MIN} characters.` }, { status: 400 },
    );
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

  // Re-inviting somebody who is already an active member of this company must
  // not be read as a new seat — otherwise a company sitting on its cap could
  // never correct a name.
  const { data: existing } = authId
    ? await admin.from('members')
        .select('company_id, is_active').eq('id', authId).maybeSingle()
    : { data: null };

  // An account that already belongs somewhere else — another company, or platform staff (company_id null) — must
  // never be pulled into this one: the upsert below would move its member row here, and a typed password would
  // reset a stranger's password. The email lookup spans every tenant, so this check is the only thing between an
  // owner and another company's account.
  if (existing && existing.company_id !== companyId) {
    return NextResponse.json({ error: `${email} already belongs to another account.` }, { status: 409 });
  }
  const alreadySeated = existing?.is_active === true;

  if (!alreadySeated) {
    const verdict = await canAddMember(admin, companyId);
    if (!verdict.allowed) {
      return NextResponse.json({ error: verdict.reason }, { status: 409 });
    }
  }

  // Only ever hand back a password this request actually set.
  let password: string | null = null;

  if (!authId) {
    password = chosen || generatePassword();
    const { data: created, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true,
    });
    if (error || !created?.user) {
      return NextResponse.json({ error: error?.message ?? 'Could not create the account.' }, { status: 500 });
    }
    authId = created.user.id;
  } else if (chosen && !existing) {
    // An account with no member row (a removed member coming back) takes the typed password. Somebody who is
    // already a member of this company keeps theirs: re-inviting a colleague must not lock them out.
    password = chosen;
    const { error } = await admin.auth.admin.updateUserById(authId, { password });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Re-inviting an existing member only reactivates them and corrects the name: `is_owner` is left alone, or
  // re-inviting the owner's own email would silently strip the company of its owner.
  const { error: memberErr } = existing
    ? await admin.from('members')
        .update({ is_active: true, ...(fullName ? { full_name: fullName } : {}) }).eq('id', authId)
    : await admin.from('members').upsert({
        id: authId,
        company_id: companyId,
        email,
        full_name: fullName,
        is_owner: false,
        is_active: true,
        ...(password ? { must_change_password: true } : {}),
      });
  if (memberErr) {
    // The trigger's own refusal, if two invites raced past the check above.
    const status = /limit reached/i.test(memberErr.message) ? 409 : 500;
    return NextResponse.json({ error: memberErr.message }, { status });
  }

  return NextResponse.json({ ok: true, memberId: authId, password });
}
