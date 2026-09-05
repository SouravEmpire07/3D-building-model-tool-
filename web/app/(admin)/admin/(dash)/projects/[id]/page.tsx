import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import { getProjectBundle, PROJECT_COLUMNS } from '@/lib/queries';
import type { Project } from '@/types/db';
import ProjectForm from '@/components/admin/ProjectForm';
import StructureEditor from '@/components/admin/StructureEditor';

export const dynamic = 'force-dynamic';

export default async function ProjectDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireMember();
  const db = await createServerClient();

  const { data } = await db.from('projects').select(PROJECT_COLUMNS).eq('id', id).maybeSingle();
  const project = data as Project | null;
  if (!project) notFound();

  const bundle = await getProjectBundle(db, project);
  const available = bundle.units.filter((u) => u.status === 'available').length;
  const mapReady = Boolean(project.geo_bounds && project.latitude != null);

  return (
    <div className="mx-auto max-w-4xl px-7 py-8">
      <nav className="mb-5 text-[13px]">
        <Link href="/admin/projects" className="text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]">
          ← Projects
        </Link>
      </nav>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">{project.name}</h1>
          <p className="mono mt-0.5 text-[13px] text-[color:var(--color-muted)]">
            /{project.slug} · {project.kind}
            {!project.is_published && ' · draft'}
          </p>
        </div>
        <div className="flex items-center gap-5 text-right">
          <Stat value={String(bundle.buildings.length)} label="buildings" />
          <Stat value={String(bundle.units.length)} label="units" />
          <Stat value={String(available)} label="available" />
        </div>
      </header>

      {project.is_published && (
        <p className="mt-4 text-[13px] text-[color:var(--color-muted)]">
          Live at{' '}
          <span className="mono text-[color:var(--color-ink)]">/{project.slug}</span>
          {!mapReady && ' — set a location to put it on the map.'}
        </p>
      )}

      <section className="mt-7">
        <h2 className="mb-3 text-[17px] font-semibold tracking-tight">Structure</h2>
        <StructureEditor project={project} buildings={bundle.buildings} units={bundle.units} />
      </section>

      <section className="mt-10">
        <h2 className="mb-3 text-[17px] font-semibold tracking-tight">Settings</h2>
        <ProjectForm companyId={project.company_id} project={project} />
      </section>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="mono text-[19px] font-semibold leading-none">{value}</p>
      <p className="mt-1 text-[11.5px] text-[color:var(--color-muted)]">{label}</p>
    </div>
  );
}
