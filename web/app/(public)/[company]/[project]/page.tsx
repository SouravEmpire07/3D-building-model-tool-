import Image from 'next/image';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createStaticClient } from '@/lib/supabase/server';
import { getCompany } from '@/lib/company';
import {
  availability, cheapestPrice, getProjectBySlug,
  listUnitsForProject, projectGalleryImages,
} from '@/lib/queries';
import { cleanText, locationLabel, projectKindLabel, tenantSeoFor } from '@/lib/seo/site';
import { buildMetadata, notFoundMetadata } from '@/lib/seo/metadata';
import { STATUS_COLOR } from '@/types/db';
import { inr } from '@/lib/format';
import Gallery from '@/components/unit/Gallery';
import ExploreTiles, { type ExploreTile } from '@/components/project/ExploreTiles';
import EnquiryForm from '@/components/unit/EnquiryForm';
import PublicShell from '@/components/public/PublicShell';

/**
 * The project landing page — the buyer's front door. Editorial and fast:
 * hero, live numbers, a gallery, the three ways to explore the inventory
 * (site view / map view / documents), and an enquiry path. No GSAP/Lenis —
 * this route didn't carry the animation stack before and doesn't need it;
 * CSS transitions on the explore tiles are enough.
 */

export const revalidate = 300;
// On a param'd route `revalidate` alone is silently ignored — without
// generateStaticParams the route renders dynamically on every request.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata(
  { params }: { params: Promise<{ company: string; project: string }> },
): Promise<Metadata> {
  const { company: companySlug, project: projectSlug } = await params;
  const company = await getCompany(companySlug);
  if (!company) return notFoundMetadata();
  const project = await getProjectBySlug(createStaticClient(), company.id, projectSlug);
  if (!project) return notFoundMetadata();

  const tenant = tenantSeoFor(company);
  const where = locationLabel(tenant.location);
  const kind = projectKindLabel(project.kind);
  return buildMetadata(tenant, {
    title: project.name,
    description:
      cleanText(project.description, 175) ||
      `${kind}${where ? ` in ${where}` : ''} by ${tenant.legalName}. Live availability, pricing and plans for every unit.`,
    path: `/${project.slug}`,
    keywords: [project.name, kind, ...(where ? [`${kind} in ${where}`] : []), tenant.name],
    ogProject: project.slug,
  });
}

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ company: string; project: string }>;
}) {
  const { company: companySlug, project: projectSlug } = await params;
  const db = createStaticClient();

  const company = await getCompany(companySlug);
  if (!company) notFound();

  const project = await getProjectBySlug(db, company.id, projectSlug);
  if (!project) notFound();

  const units = await listUnitsForProject(db, project.id);
  const { available, total } = availability(units);
  const from = cheapestPrice(units);
  const gallery = projectGalleryImages(project);
  const locality = [company.locality, company.area].filter(Boolean).join(' · ');

  const tiles: ExploreTile[] = [
    {
      href: `/${project.slug}/plan`,
      label: 'Site view',
      description: 'Walk the plan and open any unit — plot, floor or flat.',
    },
    ...(project.map_view_enabled
      ? [{
          href: `/${project.slug}/map`,
          label: 'Map view',
          description: 'See the development on the map, in its real location.',
        }]
      : []),
    {
      href: `/${project.slug}/documents`,
      label: 'Documents',
      description: 'Approvals, brochure and legal papers for this project.',
    },
  ];

  return (
    <PublicShell company={company}>
    <main>
      {/* dvh, not vh: on a phone the browser chrome makes vh overshoot, which
          pushed the stats and every Explore tile below the fold. */}
      <section className="relative h-[52dvh] min-h-[320px] w-full overflow-hidden bg-[color:var(--color-ink)] sm:h-[58dvh] sm:min-h-[420px]">
        {project.hero_image_url && (
          <Image
            src={project.hero_image_url}
            alt={project.name}
            fill
            sizes="100vw"
            quality={75}
            priority
            className="object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 mx-auto w-full max-w-5xl px-6 pb-9 text-white">
          <p className="mono text-[11px] font-medium uppercase tracking-[0.14em] text-white/75">
            {[projectKindLabel(project.kind), locality].filter(Boolean).join(' · ')}
          </p>
          <h1 className="mt-2.5 text-4xl font-bold leading-none tracking-tight sm:text-5xl">
            {project.name}
          </h1>
          {project.rera_number && (
            <p className="mono mt-3 text-[11px] text-white/70">RERA {project.rera_number}</p>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-10">
        <div className="grid gap-10 sm:grid-cols-[1fr_auto]">
          <div>
            {project.description && (
              <p className="max-w-2xl text-[16px] leading-relaxed text-[color:var(--color-ink-2)]">
                {project.description}
              </p>
            )}
            {project.brochure_url && (
              <a
                href={project.brochure_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost mt-4"
              >
                Download brochure
              </a>
            )}
          </div>

          {total > 0 && (
            <dl className="flex shrink-0 items-stretch gap-6 border-t border-[color:var(--color-line)] pt-5 sm:border-t-0 sm:border-l sm:pl-8 sm:pt-0">
              <Stat label="Homes" value={String(total)} />
              <Stat
                label="Available"
                value={String(available)}
                dotColor={STATUS_COLOR.available}
              />
              {from > 0 && <Stat label="From" value={inr(from)} />}
            </dl>
          )}
        </div>
      </section>

      {gallery.length > 0 && (
        <section className="mx-auto max-w-5xl px-6 py-4">
          <Gallery images={gallery} title={project.name} aspect="16 / 9" />
        </section>
      )}

      <section className="mx-auto max-w-5xl px-6 py-10">
        <h2 className="hd mb-4">Explore</h2>
        <ExploreTiles tiles={tiles} />
      </section>

      <section className="mx-auto max-w-5xl px-6 pb-16">
        <h2 className="hd mb-4">Enquire</h2>
        <div className="max-w-xl">
          <EnquiryForm companyId={company.id} projectId={project.id} />
        </div>
      </section>
    </main>
    </PublicShell>
  );
}

function Stat({ label, value, dotColor }: { label: string; value: string; dotColor?: string }) {
  return (
    <div>
      <p className="hd">{label}</p>
      <p className="mono mt-1 flex items-center gap-1.5 text-[22px] font-semibold tracking-tight">
        {dotColor && <i className="block h-2 w-2 rounded-full" style={{ background: dotColor }} />}
        {value}
      </p>
    </div>
  );
}
