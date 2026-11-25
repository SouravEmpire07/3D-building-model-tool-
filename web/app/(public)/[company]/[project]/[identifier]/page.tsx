import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { createStaticClient } from '@/lib/supabase/server';
import {
  getProjectBySlug, getUnitDocuments, getUnitImages, UNIT_COLUMNS, type Db,
} from '@/lib/queries';
import { getCompany } from '@/lib/company';
import { cleanText, locationLabel, tenantSeoFor } from '@/lib/seo/site';
import { buildMetadata, notFoundMetadata } from '@/lib/seo/metadata';
import { STATUS_COLOR, STATUS_LABEL } from '@/types/db';
import type { Building, Floor, Project, ProjectKind, Unit } from '@/types/db';
import { inr, sqft } from '@/lib/format';
import UnitPricing, { type ResolvedCharge } from '@/components/unit/UnitPricing';
import EnquiryForm from '@/components/unit/EnquiryForm';
import Gallery from '@/components/unit/Gallery';
import DocumentList, { unitDocumentItems } from '@/components/unit/DocumentList';
import ProjectNav from '@/components/public/ProjectNav';
import PublicShell from '@/components/public/PublicShell';

export const revalidate = 300;
// On a param'd route `revalidate` alone is silently ignored — without
// generateStaticParams the route renders dynamically on every request.
export function generateStaticParams() {
  return [];
}

/**
 * What to call one unit of this project. `units.identifier` is often just a
 * number ("1"), which made the page's <h1> literally "1" — meaningless in a
 * tab title, a search result or a shared link.
 */
const UNIT_NOUN: Record<ProjectKind, string> = {
  plotted: 'Plot',
  apartment: 'Apartment',
  villa: 'Villa',
  mixed: 'Unit',
  managed_office: 'Office',
};

/** "Plot " + "12". The prefix is kept separate so the <h1> can set the
 *  identifier in the mono face without string surgery. */
function unitTitleParts(project: Project, identifier: string): { prefix: string; full: string } {
  const noun = UNIT_NOUN[project.kind] ?? 'Unit';
  // identifier_pattern may already spell the noun out ("Plot {number}") — don't
  // produce "Plot Plot 12".
  const prefix = identifier.toLowerCase().startsWith(noun.toLowerCase()) ? '' : `${noun} `;
  return { prefix, full: `${prefix}${identifier}` };
}

function unitTypeLabel(unit: Unit): string | null {
  if (unit.type_label) return unit.type_label;
  if (unit.bedrooms) return `${unit.bedrooms} BHK`;
  return null;
}

async function loadUnit(db: Db, projectId: string, identifier: string): Promise<Unit | null> {
  const { data } = await db
    .from('units')
    .select(UNIT_COLUMNS)
    .eq('project_id', projectId)
    .eq('identifier', decodeURIComponent(identifier))
    .maybeSingle();
  return (data as Unit | null) ?? null;
}

export async function generateMetadata(
  { params }: { params: Promise<{ company: string; project: string; identifier: string }> },
): Promise<Metadata> {
  const { company: companySlug, project: projectSlug, identifier } = await params;
  const company = await getCompany(companySlug);
  if (!company) return notFoundMetadata();
  const db = createStaticClient();
  const project = await getProjectBySlug(db, company.id, projectSlug);
  if (!project) return notFoundMetadata();
  const unit = await loadUnit(db, project.id, identifier);
  if (!unit) return notFoundMetadata();

  const tenant = tenantSeoFor(company);
  const where = locationLabel(tenant.location);
  const heading = unitTitleParts(project, unit.identifier).full;
  const type = unitTypeLabel(unit);
  const price = Number(unit.total_price) || 0;

  const description = cleanText(
    [
      `${heading} at ${project.name}${where ? `, ${where}` : ''}.`,
      type ? `${type},` : null,
      `${sqft(unit.area_sqft)} super built-up.`,
      price > 0 ? `All-inclusive ${inr(price)}.` : null,
      `${STATUS_LABEL[unit.status]}.`,
    ]
      .filter(Boolean)
      .join(' '),
    180,
  );

  return buildMetadata(tenant, {
    title: `${heading} — ${project.name}`,
    description,
    path: `/${project.slug}/${encodeURIComponent(unit.identifier)}`,
    ogProject: project.slug,
    // A single unit is thin, near-duplicate content across dozens of pages and
    // its status changes hourly — link-followable, but not worth indexing.
    noIndex: true,
  });
}

export default async function UnitPage({
  params,
}: {
  params: Promise<{ company: string; project: string; identifier: string }>;
}) {
  const { company: companySlug, project: projectSlug, identifier } = await params;
  const db = createStaticClient();

  const company = await getCompany(companySlug);
  if (!company) notFound();
  const project = await getProjectBySlug(db, company.id, projectSlug);
  if (!project) notFound();

  const unit = await loadUnit(db, project.id, identifier);
  if (!unit) notFound();

  // An office unit has no sale page: its link opens the 3D view with this
  // unit's card showing (Phase 5, P4). Temporary — a unit can move or be split.
  if (project.kind === 'managed_office') redirect(`/${project.slug}/plan?unit=${unit.id}`);

  // Rate and charges are resolved by the database, not recomputed here — the
  // catalogue-plus-overrides logic lives in one place.
  const [rateRes, chargeRes, floorRes, buildingRes, shapeRes, images, documents] = await Promise.all([
    db.rpc('unit_effective_rate' as never, { p_unit: unit.id } as never),
    db.rpc('unit_charges' as never, { p_unit: unit.id } as never),
    unit.floor_id
      ? db.from('floors').select('*').eq('id', unit.floor_id).maybeSingle()
      : Promise.resolve({ data: null }),
    unit.building_id
      ? db.from('buildings').select('*').eq('id', unit.building_id).maybeSingle()
      : Promise.resolve({ data: null }),
    // Only offer "see it on the site plan" when this unit is actually drawn.
    db.from('unit_shapes').select('id').eq('unit_id', unit.id).limit(1),
    getUnitImages(unit.id),
    getUnitDocuments(unit.id),
  ]);

  const rate = Number(rateRes.data ?? project.base_rate_per_sqft ?? 0);
  const charges = (chargeRes.data ?? []) as ResolvedCharge[];
  const floor = floorRes.data as Floor | null;
  const building = buildingRes.data as Building | null;
  const isMapped = ((shapeRes.data as { id: string }[] | null) ?? []).length > 0;
  const galleryImages = images.map((img) => ({ url: img.image_url, alt: `${unit.identifier} photo` }));
  const documentItems = unitDocumentItems(documents);

  const { prefix: headingPrefix, full: heading } = unitTitleParts(project, unit.identifier);
  const type = unitTypeLabel(unit);

  // Empty rows are omitted rather than printed as an em dash, and the area is
  // stated once on the page — the pricing panel shows it only as the
  // multiplicand in "rate × area".
  const specs: [string, string][] = [
    ...(type ? ([['Type', type]] as [string, string][]) : []),
    ['Super built-up', sqft(unit.area_sqft)],
    ...(unit.carpet_area_sqft ? ([['Carpet area', sqft(unit.carpet_area_sqft)]] as [string, string][]) : []),
    ...(unit.built_up_area_sqft ? ([['Built-up', sqft(unit.built_up_area_sqft)]] as [string, string][]) : []),
    ...(unit.facing ? ([['Facing', unit.facing]] as [string, string][]) : []),
    ...(floor && building
      ? ([['Floor', `${floor.label} of ${building.name}`]] as [string, string][])
      : []),
    ...(unit.width_ft && unit.depth_ft
      ? ([['Dimensions', `${unit.width_ft} × ${unit.depth_ft} ft`]] as [string, string][])
      : []),
    ...(unit.survey_number ? ([['Survey number', unit.survey_number]] as [string, string][]) : []),
  ];

  return (
    <PublicShell company={company}>
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <ProjectNav
        projectSlug={project.slug}
        projectName={project.name}
        mapEnabled={project.map_view_enabled}
        current="unit"
        trail={unit.identifier}
      />

      <header className="border-b-2 border-[color:var(--color-ink)] pb-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[32px] font-bold leading-none tracking-tight">
              {headingPrefix}
              <span className="mono">{unit.identifier}</span>
            </h1>
            <p
              className="mt-2.5 inline-flex items-center gap-1.5 text-[13px] font-semibold"
              style={{ color: STATUS_COLOR[unit.status] }}
            >
              <i className="block h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[unit.status] }} />
              {STATUS_LABEL[unit.status]}
            </p>
          </div>
          {isMapped && (
            <Link
              href={`/${project.slug}/plan?unit=${encodeURIComponent(unit.identifier)}`}
              className="btn btn-ghost"
            >
              See it on the site plan
            </Link>
          )}
        </div>
      </header>

      {galleryImages.length > 0 && (
        <section className="mt-6">
          <Gallery images={galleryImages} title={`${heading} photos`} />
        </section>
      )}

      <section className="mt-8">
        <h2 className="hd mb-3">Specification</h2>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-2.5 sm:grid-cols-2">
          {specs.map(([k, v]) => (
            <div
              key={k}
              className="flex items-baseline justify-between gap-3 border-b border-[color:var(--color-line-soft)] pb-2"
            >
              <dt className="text-[13px] text-[color:var(--color-muted)]">{k}</dt>
              <dd className="mono m-0 text-[13.5px] font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-9">
        <h2 className="hd mb-3">Price</h2>
        <UnitPricing
          ratePerSqft={rate}
          areaSqft={Number(unit.area_sqft)}
          charges={charges}
          total={Number(unit.total_price)}
        />
      </section>

      {(unit.interior_plan_url || unit.tour_360_url) && (
        <section className="mt-9">
          <h2 className="hd mb-3">Plan &amp; tour</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {unit.interior_plan_url && (
              <Gallery
                images={[{ url: unit.interior_plan_url, alt: `${unit.identifier} interior plan` }]}
                title="Interior plan"
              />
            )}
            {unit.tour_360_url && (
              <a
                href={unit.tour_360_url}
                target="_blank"
                rel="noopener noreferrer"
                className="panel flex flex-col items-start justify-center gap-1.5 p-5 transition hover:bg-[color:var(--color-paper)]"
              >
                <span className="hd">360° tour</span>
                <span className="text-[15px] font-semibold">Open the panorama ↗</span>
                <span className="text-[13px] text-[color:var(--color-muted)]">Opens in a new tab.</span>
              </a>
            )}
          </div>
        </section>
      )}

      {unit.status === 'available' && (
        <section className="mt-9">
          <h2 className="hd mb-3">Enquire</h2>
          <EnquiryForm
            companyId={company.id}
            projectId={project.id}
            unitId={unit.id}
            unitIdentifier={unit.identifier}
          />
        </section>
      )}

      {documentItems.length > 0 && (
        <section className="mt-9">
          <h2 className="hd mb-3">Documents</h2>
          <DocumentList documents={documentItems} />
        </section>
      )}

      {project.brochure_url && (
        <section className="mt-9">
          <a
            href={project.brochure_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost"
          >
            Download the {project.name} brochure
          </a>
        </section>
      )}

      {project.rera_number && (
        <p className="mono mt-10 border-t border-[color:var(--color-line-soft)] pt-4 text-[10.5px] leading-relaxed text-[color:var(--color-muted)]">
          RERA {project.rera_number}
        </p>
      )}
    </main>
    </PublicShell>
  );
}
