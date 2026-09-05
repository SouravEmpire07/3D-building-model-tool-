import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import type { Company, Member } from '@/types/db';

export type AdminContext = {
  member: Member;
  /** null for platform staff, who are not scoped to one company. */
  company: Company | null;
  isStaff: boolean;
};

/**
 * Resolves the signed-in member. proxy.ts already gates /admin/*, but pages
 * call this so they never render against a half-known identity — and so a
 * missing member row fails closed rather than showing an empty dashboard.
 */
export async function requireMember(): Promise<AdminContext> {
  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/admin/login');

  const { data: member } = await db
    .from('members')
    .select('*')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle();
  if (!member) redirect('/admin/login');

  let company: Company | null = null;
  if (member.company_id) {
    const { data } = await db
      .from('companies').select('*').eq('id', member.company_id).maybeSingle();
    company = data ?? null;
  }

  return { member, company, isStaff: member.company_id === null };
}
