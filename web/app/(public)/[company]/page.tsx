import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createStaticClient } from '@/lib/supabase/server';
import { getCompanyBySlug, listProjects, UNIT_COLUMNS } from '@/lib/queries';
import { STATUS_COLOR } from '@/types/db';
import type { Unit } from '@/types/db';
import { inr } from '@/lib/format';

export const revalidate = 300;
export function generateStaticParams() {
  return [];
}

const KIND_LABEL: Record<string, string> = {
  plotted: 'Plotted development',
  apartment: 'Apartments',
  villa: 'Villas',
  mixed: 'Mixed development',
};

export default async function CompanyLanding({
  params,
}: {
  params: Promise<{ company: string }>;
}) {
  const { company: slug } = await params;
  const db = createStaticClient();

  const company = await getCompanyBySlug(db, slug);
  if (!company) notFound();

  const projects = (await listProjects(db, company.id)).filter((p) => p.is_published);

  const { data: unitRows } = await db
    .from('units')
    .select(UNIT_COLUMNS)
    .eq('company_id', company.id)
    .limit(5000);
  const units = (unitRows as Unit[] | null) ?? [];

  const byProject = new Map<string, Unit[]>();
  units.forEach((u) => {
    const list = byProject.get(u.project_id) ?? [];
    list.push(u);
    byProject.set(u.project_id, list);
  });

  return (
    <main className="mx-auto max-w-5xl px-6 py-16">
      <header className="border-b-2 border-[color:var(--color-ink)] pb-5">
        <p className="mono text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--color-accent)]">
          {[company.locality, company.area].filter(Boolean).join(' · ') || 'Inventory'}
        </p>
        <h1 className="mt-2.5 text-4xl font-bold leading-none tracking-tight">{company.name}</h1>
        {company.tagline && (
          <p className="mt-3 max-w-xl text-[17px] text-[color:var(--color-muted)]">{company.tagline}</p>
        )}
      </header>

      {projects.length === 0 ? (
        <p className="mt-12 text-[15px] text-[color:var(--color-muted)]">
          No published projects yet.
        </p>
      ) : (
        <ul className="mt-10 grid gap-4 sm:grid-cols-2">
          {projects.map((p) => {
            const list = byProject.get(p.id) ?? [];
            const available = list.filter((u) => u.status === 'available').length;
            const from = list.length ? Math.min(...list.map((u) => Number(u.total_price) || 0)) : 0;
            return (
              <li key={p.id}>
                <Link
                  href={`/${p.slug}`}
                  className="panel block h-full p-5 transition hover:shadow-lg"
                >
                  <p className="mono text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[color:var(--color-muted)]">
                    {KIND_LABEL[p.kind] ?? p.kind}
                  </p>
                  <h2 className="mt-1.5 text-[19px] font-semibold tracking-tight">{p.name}</h2>
                  {p.description && (
                    <p className="mt-1.5 line-clamp-2 text-[13.5px] text-[color:var(--color-muted)]">
                      {p.description}
                    </p>
                  )}
                  <div className="mt-4 flex items-center gap-4 border-t border-[color:var(--color-line-soft)] pt-3 text-[12.5px]">
                    <span className="inline-flex items-center gap-1.5">
                      <i
                        className="block h-[7px] w-[7px] rounded-full"
                        style={{ background: STATUS_COLOR.available }}
                      />
                      <span className="mono font-medium">{available}</span>
                      <span className="text-[color:var(--color-muted)]">available</span>
                    </span>
                    {from > 0 && (
                      <span className="text-[color:var(--color-muted)]">
                        from <span className="mono font-medium text-[color:var(--color-ink)]">{inr(from)}</span>
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
