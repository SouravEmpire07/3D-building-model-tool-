import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createStaticClient } from '@/lib/supabase/server';
import { getCompanyBySlug, getProjectBySlug, getProjectBundle } from '@/lib/queries';
import type { Landmark } from '@/types/db';
import ProjectMap from '@/components/map/ProjectMap';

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
  return buildMetadata(tenant, {
    title: 'Map view — ' + project.name,
    description: cleanText(`See ${project.name} on the map in its real location, with what is nearby and how long it takes to get there.`),
    path: `/${project.slug}/map`,
    ogProject: project.slug,
  });
}


export default async function ProjectMapPage({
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
  // map_view_enabled gates the on-map plot/tower overlay for this project;
  // the site-plan viewer at /plan stays available regardless.
  if (!project.map_view_enabled) notFound();

  // Landmarks are company-wide, not per project — one set of "what's nearby"
  // shared by every site. Anon-readable while the company is active, so the
  // static client is enough; an empty list simply renders no landmark UI.
  const [bundle, { data: landmarkRows }] = await Promise.all([
    getProjectBundle(db, project),
    db.from('landmarks').select('*').eq('company_id', company.id).order('name'),
  ]);

  return (
    <main className="h-dvh w-full">
      <ProjectMap
        project={bundle.project}
        buildings={bundle.buildings}
        units={bundle.units}
        shapes={bundle.shapes}
        landmarks={(landmarkRows as Landmark[] | null) ?? []}
        // The map chrome is dark glass, so the white mark is the right one when
        // the company has uploaded one.
        brand={{ name: company.name, logoUrl: company.logo_white_url ?? company.logo_url }}
        maptilerKey={process.env.NEXT_PUBLIC_MAPTILER_KEY ?? ''}
      />
    </main>
  );
}
