import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import type { Member, Project, ProjectMember } from '@/types/db';
import TeamManager from '@/components/admin/TeamManager';

export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  const { member, company, isStaff } = await requireMember();
  const db = await createServerClient();

  // RLS is NOT the scope here. A platform super's RLS sees every company, so
  // an unfiltered query leaks other tenants into this list the moment staff
  // "enter" a company. Scope to `company` whenever there is one — that covers
  // a company member (already restricted, filtered again defensively) and
  // acting staff (not restricted at all).
  const scope = company?.id ?? null;

  const memberQ = db.from('members').select('*').order('email');
  const projectQ = db.from('projects').select('id,name,slug,company_id').order('name');
  const [{ data: members }, { data: projects }, { data: access }] = await Promise.all([
    scope ? memberQ.eq('company_id', scope) : memberQ,
    scope ? projectQ.eq('company_id', scope) : projectQ,
    db.from('project_members').select('*'),
  ]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-7 sm:py-8">
      <header>
        <h1 className="text-[24px] font-bold tracking-tight">Team</h1>
        <p className="mt-0.5 max-w-2xl text-[13.5px] text-[color:var(--color-muted)]">
          Access is granted per project, the way you&rsquo;d share a document. A{' '}
          <b>viewer</b> is the sales desk: they see everything including pricing and can move a unit
          through its sales states, but cannot change pricing or structure.
        </p>
      </header>

      <TeamManager
        canInvite={isStaff || member.is_owner}
        companyId={company?.id ?? null}
        members={(members as Member[] | null) ?? []}
        projects={(projects as Pick<Project, 'id' | 'name' | 'slug' | 'company_id'>[] | null) ?? []}
        access={(access as ProjectMember[] | null) ?? []}
        selfId={member.id}
      />
    </div>
  );
}
