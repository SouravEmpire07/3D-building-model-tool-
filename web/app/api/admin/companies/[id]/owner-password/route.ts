import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/acting-company';
import { generatePassword } from '@/lib/password';
import type { Database } from '@/types/db';

/**
 * Reset a company owner's password (platform staff only).
 *
 * This is the ONLY password recovery in the product. The app sends no email,
 * so there is no self-service reset: an owner who is locked out asks a super
 * admin, who runs this and reads the new password back to them.
 *
 * Two things make that hand-over survivable, and both are non-negotiable:
 *
 *   1. must_change_password is re-armed, so the password a third party has
 *      seen is good for exactly one sign-in (proxy.ts pins them to
 *      /admin/change-password until they replace it).
 *   2. The password is returned ONCE, in this response, and is never logged,
 *      never stored in a column and never emailed. If the operator loses it,
 *      the fix is to run this again.
 *
 * Authorisation is the CALLER's own member row — active, company_id NULL.
 * Never a company id or a role claimed by the browser; the {id} in the path
 * only says which company's owner to reset, and only staff may say it.
 *
 * POST → { password, email }
 */
export const runtime = 'nodejs';

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });

  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const { data: me } = await caller
    .from('members')
    .select('company_id,is_active,must_change_password')
    .eq('id', user.id)
    .maybeSingle();
  if (!me?.is_active || me.company_id !== null) {
    return NextResponse.json(
      { error: 'Only platform staff can reset an owner’s password.' },
      { status: 403 },
    );
  }
  // proxy.ts pins a member with a forced change to one page, but /api/* is
  // outside its matcher — so the check is repeated here rather than assumed.
  // Somebody still holding a handed-over password does not hand out others.
  if (me.must_change_password) {
    return NextResponse.json({ error: 'Change your own password first.' }, { status: 403 });
  }

  // Service role: the password lives in auth.users, which no RLS-bound client
  // can write. Everything above has already established who is asking.
  const admin = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const { data: owner } = await admin
    .from('members')
    .select('id,email')
    .eq('company_id', id)
    .eq('is_owner', true)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!owner) {
    return NextResponse.json(
      { error: 'This company has no active owner to reset. Add one from Members first.' },
      { status: 404 },
    );
  }

  const password = generatePassword();

  const { error: authErr } = await admin.auth.admin.updateUserById(owner.id, { password });
  if (authErr) {
    return NextResponse.json(
      { error: authErr.message || 'Could not set the password.' },
      { status: 500 },
    );
  }

  // Re-arm the forced change. A failure here is reported rather than
  // swallowed: the owner can now sign in with a password the operator has
  // read, and nobody would be forcing them to replace it.
  const { error: flagErr } = await admin
    .from('members').update({ must_change_password: true }).eq('id', owner.id);
  if (flagErr) {
    return NextResponse.json(
      {
        error:
          'The password was changed but the forced-change flag could not be set. ' +
          'Ask the owner to change it themselves after signing in.',
        password,
        email: owner.email,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ password, email: owner.email });
}
