import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CAN_WRITE_RANK, projectRank, requireMember } from '@/lib/admin';
import { createServerClient } from '@/lib/supabase/server';
import { buildScene } from '@/lib/office/scene';
import { officeModelRepository } from '@/server/office/repositories/office-model.repository';
import { getOfficeModel } from '@/server/office/services/office-model.service';
import OfficeViewer from '@/components/office/viewer/OfficeViewer';
import type { Project } from '@/types/db';
import '@/components/admin/project/project.css';

export const dynamic = 'force-dynamic';

/**
 * Staff 3D view of a managed-office project. Members who can edit
 * (rank ≥ CAN_WRITE_RANK) also get lease-derived facts on the unit card;
 * viewers see the same model without them, and RLS would refuse the leases
 * anyway.
 */
export default async function OfficeModelPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tower?: string | string[] }>;
}) {
  const { id } = await params;
  // `?tower=` comes from View in Map: open framed on that tower (an unknown id opens the compound).
  const { tower } = await searchParams;
  const initialTowerId = typeof tower === 'string' ? tower : null;
  const ctx = await requireMember();
  const db = await createServerClient();

  const { data } = await db.from('projects').select('*').eq('id', id).maybeSingle();
  const project = data as Project | null;
  if (!project || project.kind !== 'managed_office') notFound();

  const rank = await projectRank(ctx, project);
  if (rank === 0) notFound();

  const loaded = await getOfficeModel(officeModelRepository(db), project.id, { withPrivate: rank >= CAN_WRITE_RANK });
  if (!loaded) notFound();
  const scene = buildScene(loaded.model);

  return (
    <div className="pj-page flex h-full min-h-[560px] flex-col">
      <div className="flex shrink-0 flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3 sm:px-8">
        <Link href={`/admin/projects/${project.id}`} className="pj-btn pj-btn-quiet -ml-1.5">
          <span aria-hidden>←</span> {project.name}
        </Link>
        <span className="pj-micro">3D view · {scene.towers.length} towers</span>
      </div>
      <div className="min-h-0 flex-1">
        <OfficeViewer scene={scene} privateByUnit={loaded.privateByUnit} projectId={project.id} canSetStatus={rank >= 1} liveProjectId={project.id} initialTowerId={initialTowerId} />
      </div>
    </div>
  );
}
