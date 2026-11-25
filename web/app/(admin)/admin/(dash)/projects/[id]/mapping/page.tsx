import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { CAN_WRITE_RANK, projectRank, requireMember } from '@/lib/admin';
import { getProjectBundle, PROJECT_COLUMNS } from '@/lib/queries';
import type { Project } from '@/types/db';
import MappingShell from '@/components/admin/polygon/MappingShell';

export const dynamic = 'force-dynamic';

export default async function MappingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireMember();
  const db = await createServerClient();

  const { data } = await db.from('projects').select(PROJECT_COLUMNS).eq('id', id).maybeSingle();
  const project = data as Project | null;
  if (!project) notFound();
  // Office units are edited only from the office screens (Phase 6, L2): this residential screen's status
  // menu and bulk edit would only meet the database guard, and could edit area or price outside the office editor.
  if (project.kind === 'managed_office') redirect(`/admin/projects/${project.id}`);

  // Drawing inventory is an editor action. RLS would refuse the writes anyway;
  // refusing here means a viewer never sees a canvas that cannot be saved.
  const rank = await projectRank(ctx, project);
  if (rank < CAN_WRITE_RANK) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-7 sm:py-8">
        <div className="panel p-7">
          <p className="text-[15px] font-semibold">Mapping needs edit access</p>
          <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">
            Your role on {project.name} lets you view inventory and change unit status.
            Drawing units on a plan is an editor action — ask the company owner for
            editor access.
          </p>
          <Link href={`/admin/projects/${project.id}`} className="btn mt-5">
            Back to the project
          </Link>
        </div>
      </div>
    );
  }

  const bundle = await getProjectBundle(db, project);

  return (
    <MappingShell
      project={bundle.project}
      buildings={bundle.buildings}
      units={bundle.units}
      shapes={bundle.shapes}
    />
  );
}
