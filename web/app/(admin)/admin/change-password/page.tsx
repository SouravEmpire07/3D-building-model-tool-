import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import ChangePasswordForm from './ChangePasswordForm';

/**
 * Set a new password.
 *
 * Deliberately OUTSIDE the (dash) group: a member who is being forced through
 * here must not be able to read the nav, the company name or anything else the
 * shell renders, and the shell must not be able to send them back around the
 * loop. proxy.ts is what pins them here — this page only draws the form.
 */
export const dynamic = 'force-dynamic';

export default async function ChangePasswordPage() {
  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/admin/login');

  // Same rule as everywhere else: authenticated is not admin. A signed-in
  // stranger gets the login page, not a password form.
  const { data: member } = await db
    .from('members')
    .select('*')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle();
  if (!member) redirect('/admin/login');

  return <ChangePasswordForm email={member.email} forced={member.must_change_password} />;
}
