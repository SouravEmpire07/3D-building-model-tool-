import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createStaticClient } from '@/lib/supabase/server';
import { getCompany } from '@/lib/company';
import { listProjects, UNIT_COLUMNS } from '@/lib/queries';
import { cleanText, locationLabel, projectKindLabel, tenantSeoFor } from '@/lib/seo/site';
import { buildMetadata, notFoundMetadata } from '@/lib/seo/metadata';
import { STATUS_COLOR } from '@/types/db';
import type { Unit } from '@/types/db';
import { inr } from '@/lib/format';
import PublicShell from '@/components/public/PublicShell';

export const revalidate = 300;
// On a param'd route `revalidate` alone is silently ignored — without
// generateStaticParams the route renders dynamically on every request.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata(
  { params }: { params: Promise<{ company: string }> },
): Promise<Metadata> {
  const { company: slug } = await params;
  const company = await getCompany(slug);
  if (!company) return notFoundMetadata();

  const tenant = tenantSeoFor(company);
  const where = locationLabel(tenant.location);
  return buildMetadata(tenant, {
    // The company landing already carries the brand, so it opts out of the
    // layout's "%s · <legal name>" template.
    absoluteTitle: true,
    title: where ? `${tenant.name} — property in ${where}` : tenant.name,
    description: cleanText(
      `${tenant.tagline}. Browse every project by ${tenant.legalName}${where ? ` in ${where}` : ''} — live availability, pricing and plans for each unit.`,
      180,
    ),
    path: '/',
    keywords: tenant.keywords,
  });
}

export default async function CompanyLanding({
  params,
}: {
  params: Promise<{ company: string }>;
}) {
  const { company: slug } = await params;
  const db = createStaticClient();

  const company = await getCompany(slug);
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
    <PublicShell company={company}>
    <main className="mx-auto w-full max-w-5xl px-6 py-14">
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
          No projects are open for enquiry right now. Please check back soon.
        </p>
      ) : (
        <ul className="mt-10 grid list-none gap-5 p-0 sm:grid-cols-2">
          {projects.map((p) => {
            const list = byProject.get(p.id) ?? [];
            const available = list.filter((u) => u.status === 'available').length;
            const from = list.length ? Math.min(...list.map((u) => Number(u.total_price) || 0)) : 0;
            // thumbnail first, hero as the fallback: the admin uploader promises
            // the thumbnail is "used on the company landing page", and before
            // this the page rendered no images at all.
            const image = p.thumbnail_url || p.hero_image_url;
            return (
              <li key={p.id}>
                <Link
                  href={`/${p.slug}`}
                  className="panel flex h-full flex-col overflow-hidden transition hover:shadow-lg"
                >
                  <div className="relative aspect-[16/10] w-full bg-[color:var(--color-ink)]">
                    {image && (
                      <Image
                        src={image}
                        alt={p.name}
                        fill
                        sizes="(max-width: 640px) 100vw, 460px"
                        quality={75}
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <p className="mono text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[color:var(--color-muted)]">
                      {projectKindLabel(p.kind)}
                    </p>
                    <h2 className="mt-1.5 text-[19px] font-semibold tracking-tight">{p.name}</h2>
                    {p.description && (
                      <p className="mt-1.5 line-clamp-2 text-[13.5px] text-[color:var(--color-muted)]">
                        {p.description}
                      </p>
                    )}
                    {/* mt-auto pins the stat rule to the card bottom so it lines
                        up across cards with different description lengths. */}
                    <div className="mt-auto flex items-center gap-4 border-t border-[color:var(--color-line-soft)] pt-3 text-[12.5px]">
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
                          from{' '}
                          <span className="mono font-medium text-[color:var(--color-ink)]">{inr(from)}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
    </PublicShell>
  );
}
