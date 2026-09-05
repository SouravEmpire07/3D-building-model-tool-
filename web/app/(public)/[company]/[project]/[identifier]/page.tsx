import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createStaticClient } from '@/lib/supabase/server';
import { getCompanyBySlug, getProjectBySlug, UNIT_COLUMNS } from '@/lib/queries';
import { STATUS_COLOR, STATUS_LABEL } from '@/types/db';
import type { Building, Floor, Unit } from '@/types/db';
import { sqft } from '@/lib/format';
import UnitPricing, { type ResolvedCharge } from '@/components/unit/UnitPricing';
import EnquiryForm from '@/components/unit/EnquiryForm';

export const revalidate = 300;
export function generateStaticParams() {
  return [];
}

export default async function UnitPage({
  params,
}: {
  params: Promise<{ company: string; project: string; identifier: string }>;
}) {
  const { company: companySlug, project: projectSlug, identifier } = await params;
  const db = createStaticClient();

  const company = await getCompanyBySlug(db, companySlug);
  if (!company) notFound();
  const project = await getProjectBySlug(db, company.id, projectSlug);
  if (!project) notFound();

  const { data: unitRow } = await db
    .from('units')
    .select(UNIT_COLUMNS)
    .eq('project_id', project.id)
    .eq('identifier', decodeURIComponent(identifier))
    .maybeSingle();
  const unit = unitRow as Unit | null;
  if (!unit) notFound();

  // Rate and charges are resolved by the database, not recomputed here — the
  // catalogue-plus-overrides logic lives in one place.
  const [rateRes, chargeRes, floorRes, buildingRes] = await Promise.all([
    db.rpc('unit_effective_rate' as never, { p_unit: unit.id } as never),
    db.rpc('unit_charges' as never, { p_unit: unit.id } as never),
    unit.floor_id
      ? db.from('floors').select('*').eq('id', unit.floor_id).maybeSingle()
      : Promise.resolve({ data: null }),
    unit.building_id
      ? db.from('buildings').select('*').eq('id', unit.building_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const rate = Number(rateRes.data ?? project.base_rate_per_sqft ?? 0);
  const charges = (chargeRes.data ?? []) as ResolvedCharge[];
  const floor = floorRes.data as Floor | null;
  const building = buildingRes.data as Building | null;

  const specs: [string, string][] = [
    ['Type', unit.type_label ?? (unit.bedrooms ? `${unit.bedrooms} BHK` : '—')],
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
    <main className="mx-auto max-w-3xl px-6 py-12">
      <nav className="mb-6 text-[13px]">
        <Link href={`/${project.slug}`} className="text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]">
          ← {project.name}
        </Link>
      </nav>

      <header className="border-b-2 border-[color:var(--color-ink)] pb-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="mono text-[32px] font-bold leading-none tracking-tight">{unit.identifier}</h1>
            <p
              className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold"
              style={{ color: STATUS_COLOR[unit.status] }}
            >
              <i className="block h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[unit.status] }} />
              {STATUS_LABEL[unit.status]}
            </p>
          </div>
        </div>
      </header>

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

      {project.rera_number && (
        <p className="mono mt-10 border-t border-[color:var(--color-line-soft)] pt-4 text-[10.5px] leading-relaxed text-[color:var(--color-muted)]">
          RERA {project.rera_number}
        </p>
      )}
    </main>
  );
}
