import Link from 'next/link';
import { notFound } from 'next/navigation';
import { projectRank, requireMember } from '@/lib/admin';
import { createServerClient } from '@/lib/supabase/server';
import { makeMapFrame, sceneToMapFrame, type MapFrameInput } from '@/lib/office/map-frame';
import { clipToPark, parkBoundary } from '@/lib/office/park';
import { buildScene } from '@/lib/office/scene';
import { officeModelRepository } from '@/server/office/repositories/office-model.repository';
import { getOfficeModel } from '@/server/office/services/office-model.service';
import OfficeMapShell from '@/components/office/map/OfficeMapShell';
import type { Project } from '@/types/db';
import '@/components/admin/project/project.css';

export const dynamic = 'force-dynamic';

/**
 * Staff "View in Map" (design docs/superpowers/specs/2026-12-01-office-map-view-design.md): the park's 3D model on a
 * free street map at its real position. Same access rule as the 3D view page (any project member). Only projects
 * with a map position (`geo_bounds` and the site frame size) have one. No private data is loaded: the map shows what
 * the 3D view's compound shows, never leases.
 */
export default async function OfficeMapPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireMember();
  const db = await createServerClient();

  const { data } = await db.from('projects').select('*').eq('id', id).maybeSingle();
  const project = data as Project | null;
  if (!project || project.kind !== 'managed_office') notFound();

  const rank = await projectRank(ctx, project);
  if (rank === 0) notFound();
  if (!project.geo_bounds || !project.site_plan_width || !project.site_plan_height) notFound();

  const loaded = await getOfficeModel(officeModelRepository(db), project.id, { withPrivate: false });
  if (!loaded) notFound();
  const scene = buildScene(loaded.model);

  // Convert once, here: the map draws evenly only in its own metres, and the park is drawn only inside its outline.
  const frameInput: MapFrameInput = {
    geo: project.geo_bounds,
    sitePx: { w: project.site_plan_width, h: project.site_plan_height },
    k: Number(loaded.model.office.site_m_per_px) || 1,
    origin: scene.origin,
  };
  const mapScene = sceneToMapFrame(scene, makeMapFrame(frameInput));
  const shown = clipToPark(mapScene, parkBoundary(mapScene.towers, 30));

  return (
    <div className="pj-page flex h-full min-h-[560px] flex-col">
      <div className="flex shrink-0 flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3 sm:px-8">
        <Link href={`/admin/projects/${project.id}`} className="pj-btn pj-btn-quiet -ml-1.5">
          <span aria-hidden>←</span> {project.name}
        </Link>
        <span className="pj-micro">Map view · {scene.towers.length} towers</span>
        <Link href={`/admin/projects/${project.id}/office`} className="pj-btn pj-btn-quiet">
          Open 3D view
        </Link>
      </div>
      <div className="min-h-0 flex-1">
        <OfficeMapShell scene={shown} frameInput={frameInput} projectId={project.id} liveProjectId={project.id} />
      </div>
    </div>
  );
}
