import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import type { Member, Project, ProjectMember } from '@/types/db';
import TeamManager from '@/components/admin/TeamManager';

export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  const { member, company, isStaff } = await requireMember();
  const db = await createServerClient();

  const [{ data: members }, { data: projects }, { data: access }] = await Promise.all([
    db.from('members').select('*').order('email'),
    db.from('projects').select('id,name,slug,company_id').order('name'),
    db.from('project_members').select('*'),
  ]);

  return (
    <div className="mx-auto max-w-4xl px-7 py-8">
      <header>
        <h1 className="text-[24px] font-bold tracking-tight">Team</h1>
        <p className="mt-0.5 text-[13.5px] text-[color:var(--color-muted)]">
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
