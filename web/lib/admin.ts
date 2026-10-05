import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { readActingCompanyId } from '@/lib/acting-company';
import { adminScopeFromHost } from '@/lib/tenant';
import type { Company, Member, Project, ProjectRole } from '@/types/db';

export type AdminContext = {
  member: Member;
  /**
   * The company this session is scoped to. null ONLY for platform staff who
   * are not currently acting inside a company.
   */
  company: Company | null;
  /** members.company_id IS NULL. Stays true while acting, so staff-only pages keep working. */
  isStaff: boolean;
  /**
   * true when platform staff are inside ONE company (scoped support access),
   * whether they entered through the act-as cookie or simply opened that
   * company's own admin host. Either way `company` is that company and every
   * company-scoped page behaves as it would for its owner.
   */
  acting: boolean;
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

  const isStaff = member.company_id === null;
  let company: Company | null = null;
  let acting = false;

  if (member.company_id) {
    const { data } = await db
      .from('companies').select('*').eq('id', member.company_id).maybeSingle();
    company = data ?? null;
  } else {
    // The acting cookie is honoured for staff ONLY. A stale or forged cookie
    // on a company member's browser must never re-scope their session.
    const actingId = await readActingCompanyId();
    if (actingId) {
      const { data } = await db.from('companies').select('*').eq('id', actingId).maybeSingle();
      if (data) {
        company = data;
        acting = true;
      }
    }

    // Failing that, the HOST scopes them. Staff who open a tenant's own admin
    // host are standing in that company's admin, and a super's RLS sees every
    // company — so without this the page would quietly list every tenant's
    // projects, members and leads under one client's banner. Scoping here fixes
    // it once, for every page, instead of each query remembering to.
    if (!company) {
      const scope = adminScopeFromHost((await headers()).get('host'));
      if (scope?.type === 'tenant') {
        const { data } = await db
          .from('companies').select('*').eq('slug', scope.slug).maybeSingle();
        if (data) {
          company = data;
          acting = true;
        }
      }
    }
  }

  return { member, company, isStaff, acting };
}

/**
 * How much of a project this member may do, mirroring `private.project_rank`
 * in the database so the UI hides what RLS would refuse anyway.
 *
 *   4 platform staff, or the owner of the company that owns the project
 *   3 project admin · 2 editor · 1 viewer · 0 no access
 *
 * A VIEWER (1) may change unit status and nothing else — that is why status is
 * always its own control rather than a field inside a larger form. Anything
 * that writes inventory, pricing, media or polygons needs 2.
 */
export const CAN_WRITE_RANK = 2;

export async function projectRank(ctx: AdminContext, project: Project): Promise<number> {
  if (ctx.isStaff) return 4;
  if (ctx.member.is_owner && ctx.member.company_id === project.company_id) return 4;

  const db = await createServerClient();
  const { data } = await db
    .from('project_members')
    .select('role')
    .eq('project_id', project.id)
    .eq('member_id', ctx.member.id)
    .maybeSingle();

  const role = data?.role as ProjectRole | undefined;
  return role === 'admin' ? 3 : role === 'editor' ? 2 : role === 'viewer' ? 1 : 0;
}
