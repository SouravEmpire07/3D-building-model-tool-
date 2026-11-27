import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createStaticClient } from '@/lib/supabase/server';
import { getCompanyBySlug, getProjectBySlug, getProjectBundle } from '@/lib/queries';
import { buildSurfaces, defaultSurface } from '@/components/site-plan/types';
import PlanShell from '@/components/site-plan/PlanShell';
import PublicOfficeShell from '@/components/office/viewer/PublicOfficeShell';
import { buildScene } from '@/lib/office/scene';
import { officeModelRepository } from '@/server/office/repositories/office-model.repository';
import { getOfficeModel } from '@/server/office/services/office-model.service';

import { cleanText, tenantSeoFor } from '@/lib/seo/site';
import { buildMetadata, notFoundMetadata } from '@/lib/seo/metadata';

export const revalidate = 300;

// On a param'd route `revalidate` alone is silently ignored — without
// generateStaticParams the route renders dynamically on every request.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ company: string; project: string }>;
}): Promise<Metadata> {
  const { company: companySlug, project: projectSlug } = await params;
  const db = createStaticClient();
  const company = await getCompanyBySlug(db, companySlug);
  if (!company) return notFoundMetadata();
  const project = await getProjectBySlug(db, company.id, projectSlug);
  if (!project) return notFoundMetadata();

  const tenant = tenantSeoFor(company);
  // A managed office shows the 3D model here, with rents, not a site plan with prices.
  const office = project.kind === 'managed_office';
  return buildMetadata(tenant, {
    title: (office ? '3D view — ' : 'Site view — ') + project.name,
    description: cleanText(office
      ? `Explore ${project.name} in 3D: open any tower, floor and office unit to see what is available, its size and its asking rent.`
      : `Walk the site plan of ${project.name} and open any unit — see what is available, its size and its price.`),
    path: `/${project.slug}/plan`,
    ogProject: project.slug,
  });
}


export default async function PlanPage({
  params,
}: {
  params: Promise<{ company: string; project: string }>;
}) {
  const { company: companySlug, project: projectSlug } = await params;
  const db = createStaticClient();

  const company = await getCompanyBySlug(db, companySlug);
  if (!company) notFound();

  const project = await getProjectBySlug(db, company.id, projectSlug);
  if (!project) notFound();

  // Managed office (Phase 5): the 3D model, built here from public rows only.
  // withPrivate:false — no lease-derived facts exist anywhere on this path.
  if (project.kind === 'managed_office') {
    const loaded = await getOfficeModel(officeModelRepository(db), project.id, { withPrivate: false });
    if (!loaded) notFound();
    return (
      <main className="relative w-full overflow-hidden" style={{ height: '100dvh' }}>
        <PublicOfficeShell
          scene={buildScene(loaded.model)}
          companyId={company.id}
          projectId={project.id}
          projectSlug={project.slug}
          projectName={project.name}
        />
      </main>
    );
  }

  const bundle = await getProjectBundle(db, project);

  // The plan image is coordinate-sensitive (polygons are authored against
  // its pixel space) so it's loaded raw, not through next/image — preload it
  // here so the first paint doesn't wait on the client bundle to request it.
  const surfaces = buildSurfaces(bundle.project, bundle.buildings, bundle.shapes);
  const initialImageUrl = defaultSurface(surfaces)?.imageUrl ?? null;

  return (
    <>
      {initialImageUrl && <link rel="preload" as="image" href={initialImageUrl} />}
      <main className="relative h-dvh w-full overflow-hidden" style={{ height: '100dvh' }}>
        <PlanShell
          project={bundle.project}
          buildings={bundle.buildings}
          units={bundle.units}
          shapes={bundle.shapes}
        />
      </main>
    </>
  );
}
