import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { passwordProblem } from '@/lib/password';
import type { Database } from '@/types/db';

/**
 * Set the signed-in member's own password, and clear
 * members.must_change_password, in ONE server-side step.
 *
 * One step matters: if the browser could set the password and clear the flag
 * separately, a member could clear the flag alone and walk out of the forced
 * change with the temporary password still live. Neither half is exposed to
 * the client — the flag is written here or not at all.
 *
 * The CURRENT password is required even though the caller already holds a
 * session. With no second factor and no email recovery, a stolen session
 * cookie would otherwise be enough to take the account over permanently; this
 * keeps a hijacked session limited to the life of that cookie. The member has
 * just typed the password at sign-in, so it costs them nothing.
 *
 * Body: { currentPassword, newPassword } → { ok: true }
 */
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user?.email) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  // Authenticated is not admin: only an ACTIVE member may use this.
  const { data: me } = await caller
    .from('members').select('is_active').eq('id', user.id).maybeSingle();
  if (!me?.is_active) return NextResponse.json({ error: 'Not permitted.' }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const currentPassword = String(body.currentPassword ?? '');
  const newPassword = String(body.newPassword ?? '');

  const problem = passwordProblem(newPassword);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  if (newPassword === currentPassword) {
    return NextResponse.json(
      { error: 'Choose a password different from the one you have now.' },
      { status: 400 },
    );
  }

  // Verify the current password on a throwaway, non-persisting client. It
  // writes no cookie and its session is never stored anywhere; the email comes
  // from the SESSION, never from the request body. signOut() is deliberately
  // not called — its default scope is GLOBAL, which would revoke every refresh
  // token the member holds, including the cookie session making this request.
  const check = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const { error: wrongPassword } = await check.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  });
  if (wrongPassword) {
    return NextResponse.json({ error: 'That current password is not right.' }, { status: 400 });
  }

  const admin = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const { error: updateErr } = await admin.auth.admin.updateUserById(user.id, {
    password: newPassword,
  });
  if (updateErr) {
    return NextResponse.json(
      { error: updateErr.message || 'Could not change the password.' },
      { status: 400 },
    );
  }

  // Order matters: the password is already the member's own, so a failure here
  // leaves them merely asked to change it again — never signed in with a
  // password somebody else still knows.
  const { error: flagErr } = await admin
    .from('members').update({ must_change_password: false }).eq('id', user.id);
  if (flagErr) return NextResponse.json({ error: flagErr.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
