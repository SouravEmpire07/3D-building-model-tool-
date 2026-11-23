import Link from 'next/link';
import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import { listProjects, UNIT_COLUMNS } from '@/lib/queries';
import type { Unit } from '@/types/db';
import '@/components/admin/project/project.css';

export const dynamic = 'force-dynamic';

const KIND_LABEL: Record<string, string> = {
  plotted: 'Plots', apartment: 'Apartments', villa: 'Villas', mixed: 'Mixed',
  managed_office: 'Managed office',
};

/**
 * Every project, as a list of lines rather than a wall of cards. A project is
 * an entry in a book: a hairline between entries, its address in the mono face
 * because that is what gets compared down a column, and no box around any of it.
 */
export default async function ProjectsPage() {
  const { company } = await requireMember();
  const db = await createServerClient();

  // Platform staff see every company's projects; RLS allows it and the list
  // would otherwise be empty for them.
  const projects = company
    ? await listProjects(db, company.id)
    : ((await db.from('projects').select('*').order('created_at')).data ?? []);

  // Narrow to the projects actually listed: unfiltered this pulls every
  // company's units for a super, which is both a leak and a big payload.
  const ids = projects.map((p) => p.id);
  const { data: unitRows } = ids.length
    ? await db.from('units').select(UNIT_COLUMNS).in('project_id', ids).limit(10000)
    : { data: [] };
  const units = ((unitRows as Unit[] | null) ?? []);
  const byProject = new Map<string, Unit[]>();
  units.forEach((u) => {
    const list = byProject.get(u.project_id) ?? [];
    list.push(u);
    byProject.set(u.project_id, list);
  });

  // Platform-wide, a row without its owner is unreadable — three "Phase 1"s
  // from three clients look identical. Only fetched when the list is unscoped.
  const companyName = new Map<string, string>();
  if (!company && ids.length) {
    const { data: owners } = await db
      .from('companies')
      .select('id,name')
      .in('id', [...new Set(projects.map((p) => p.company_id))]);
    (owners ?? []).forEach((c) => companyName.set(c.id, c.name));
  }

  return (
    <div className={`pj-page min-h-full`}>

      <div className="mx-auto w-full max-w-[1120px] px-5 py-8 sm:px-8 sm:py-10">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <h1 className="pj-title-lg">Projects</h1>
          <Link href="/admin/projects/new" className="pj-btn">New project</Link>
        </header>

        {projects.length === 0 ? (
          <div className="mt-10 max-w-[52ch]">
            <h2 className="pj-h2">Nothing here yet</h2>
            <p className="pj-lead mt-2">
              Pick a type, name it, drop a pin. Everything else comes after.
            </p>
            <Link href="/admin/projects/new" className="pj-btn mt-5">Create the first one</Link>
          </div>
        ) : (
          <ul className="mt-8 border-t border-[color:var(--pj-line)]">
            {projects.map((p) => {
              const list = byProject.get(p.id) ?? [];
              const available = list.filter((u) => u.status === 'available').length;
              const owner = companyName.get(p.company_id);
              return (
                <li key={p.id}>
                  <Link
                    href={`/admin/projects/${p.id}`}
                    className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-[color:var(--pj-line-soft)] px-2 py-3.5 transition-colors hover:bg-[color:var(--pj-sunk)]"
                  >
                    <span className="min-w-0 flex-1 basis-full sm:basis-0">
                      <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="text-[14.5px] font-semibold">{p.name}</span>
                        <span className="pj-num pj-micro">/{p.slug}</span>
                        {!p.is_published && <span className="pj-meta font-semibold">Draft</span>}
                      </span>
                      <span className="pj-micro mt-0.5 block">
                        {KIND_LABEL[p.kind] ?? p.kind}
                        {owner && <span> · {owner}</span>}
                      </span>
                    </span>
                    <span className="pj-num shrink-0 text-right text-[13px] tabular-nums">
                      <span className="font-semibold">{list.length}</span>
                      <span className="pj-micro"> {list.length === 1 ? 'unit' : 'units'}</span>
                    </span>
                    <span className="pj-num w-[92px] shrink-0 text-right text-[13px] tabular-nums">
                      <span className="font-semibold">{available}</span>
                      <span className="pj-micro"> available</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
