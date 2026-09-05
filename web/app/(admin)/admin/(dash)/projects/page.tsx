import Link from 'next/link';
import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import { listProjects, UNIT_COLUMNS } from '@/lib/queries';
import { STATUS_COLOR } from '@/types/db';
import type { Unit } from '@/types/db';

export const dynamic = 'force-dynamic';

const KIND_LABEL: Record<string, string> = {
  plotted: 'Plotted', apartment: 'Apartment', villa: 'Villa', mixed: 'Mixed',
};

export default async function ProjectsPage() {
  const { company, isStaff } = await requireMember();
  const db = await createServerClient();

  // Platform staff see every company's projects; RLS allows it and the list
  // would otherwise be empty for them.
  const projects = company
    ? await listProjects(db, company.id)
    : ((await db.from('projects').select('*').order('created_at')).data ?? []);

  const { data: unitRows } = await db.from('units').select(UNIT_COLUMNS).limit(10000);
  const units = (unitRows as Unit[] | null) ?? [];
  const byProject = new Map<string, Unit[]>();
  units.forEach((u) => {
    const list = byProject.get(u.project_id) ?? [];
    list.push(u);
    byProject.set(u.project_id, list);
  });

  return (
    <div className="mx-auto max-w-4xl px-7 py-8">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">Projects</h1>
          <p className="mt-0.5 text-[13.5px] text-[color:var(--color-muted)]">
            {isStaff ? 'Every project on the platform.' : `Inventory for ${company?.name}.`}
          </p>
        </div>
        <Link href="/admin/projects/new" className="btn">New project</Link>
      </header>

      {projects.length === 0 ? (
        <div className="panel mt-8 p-8 text-center">
          <p className="text-[15px] font-semibold">No projects yet</p>
          <p className="mx-auto mt-1.5 max-w-sm text-[13.5px] text-[color:var(--color-muted)]">
            Create one, add a building and its floors, then draw the units. The public
            site and the map follow automatically.
          </p>
          <Link href="/admin/projects/new" className="btn mt-5">Create your first project</Link>
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-2.5">
          {projects.map((p) => {
            const list = byProject.get(p.id) ?? [];
            const available = list.filter((u) => u.status === 'available').length;
            return (
              <li key={p.id}>
                <Link href={`/admin/projects/${p.id}`}
                      className="panel flex items-center gap-4 p-4 transition hover:shadow-md">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[15.5px] font-semibold tracking-tight">{p.name}</span>
                      <span className="mono rounded bg-[color:var(--color-paper-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-muted)]">
                        {KIND_LABEL[p.kind] ?? p.kind}
                      </span>
                      {!p.is_published && (
                        <span className="mono rounded bg-[#fdf3e3] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#a8620b]">
                          Draft
                        </span>
                      )}
                    </div>
                    <p className="mono mt-1 text-[12px] text-[color:var(--color-muted)]">/{p.slug}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="mono text-[15px] font-semibold">{list.length}</p>
                    <p className="text-[11.5px] text-[color:var(--color-muted)]">units</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="mono text-[15px] font-semibold" style={{ color: STATUS_COLOR.available }}>
                      {available}
                    </p>
                    <p className="text-[11.5px] text-[color:var(--color-muted)]">available</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
