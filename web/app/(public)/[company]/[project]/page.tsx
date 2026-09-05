import { notFound } from 'next/navigation';
import { createStaticClient } from '@/lib/supabase/server';
import { getCompanyBySlug, getProjectBySlug, getProjectBundle } from '@/lib/queries';
import ProjectMap from '@/components/map/ProjectMap';

export const revalidate = 300;

// On a param'd route `revalidate` alone is silently ignored — without
// generateStaticParams the route renders dynamically on every request.
export function generateStaticParams() {
  return [];
}

export default async function ProjectPage({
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

  const bundle = await getProjectBundle(db, project);

  return (
    <main className="h-dvh w-full">
      <ProjectMap
        project={bundle.project}
        buildings={bundle.buildings}
        units={bundle.units}
        shapes={bundle.shapes}
        maptilerKey={process.env.NEXT_PUBLIC_MAPTILER_KEY ?? ''}
      />
    </main>
  );
}
