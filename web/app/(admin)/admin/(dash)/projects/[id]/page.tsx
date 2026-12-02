import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { CAN_WRITE_RANK, projectRank, requireMember } from '@/lib/admin';
import { tenantUrls } from '@/lib/acting-company';
import { canPublishProject } from '@/lib/limits';
import { getProjectBundle, PROJECT_COLUMNS } from '@/lib/queries';
import { STATUS_COLOR, STATUS_LABEL, UNIT_STATUSES } from '@/types/db';
import type { Block, ChargeTemplate, Phase, Project, ProjectDocument } from '@/types/db';
import StructureEditor from '@/components/admin/StructureEditor';
import ProjectDocuments from '@/components/admin/ProjectDocuments';
import DeleteProject from '@/components/admin/DeleteProject';
import LayerNav from '@/components/admin/project/LayerNav';
import ProjectFields from '@/components/admin/project/ProjectFields';
import ChargesEditor from '@/components/admin/project/ChargesEditor';
import PublishPanel, { type PublishAllowance } from '@/components/admin/project/PublishPanel';
import {
  buildLayers, isPlotted, unfinished, type LayerKey,
} from '@/components/admin/project/layers';
import '@/components/admin/project/project.css';
import OfficeManage from '@/components/admin/office/OfficeManage';
import { officeProjectsRepository } from '@/server/office/repositories/office-projects.repository';
import { getOfficeProject } from '@/server/office/services/office-projects.service';

export const dynamic = 'force-dynamic';

const KIND_LABEL: Record<string, string> = {
  plotted: 'Plots', apartment: 'Apartments', villa: 'Villas', mixed: 'Mixed',
  managed_office: 'Managed office',
};

const KEYS: LayerKey[] = [
  'details', 'location', 'site-plan', 'structure', 'inventory',
  'mapping', 'pricing', 'media', 'documents', 'publish',
];

/**
 * Manage a project — the setup, in layers, at their own pace.
 *
 * The screen is one list and one panel. The list is every layer with what is
 * actually true of it right now; the panel is whichever one you are in. There
 * is no wizard: any layer opens at any time, and a layer that cannot do its job
 * yet says what it is waiting for and links to it.
 *
 * The editors themselves are the ones that already exist. This page decides
 * WHICH one you are looking at and what it is called for this kind of project —
 * a plotted project is never shown a building or a floor, and its site plan
 * talks about plots where an apartment project's talks about towers.
 */
export default async function ProjectManage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ layer?: string }>;
}) {
  const { id } = await params;
  const { layer: asked } = await searchParams;
  const ctx = await requireMember();
  const db = await createServerClient();

  const { data } = await db.from('projects').select(PROJECT_COLUMNS).eq('id', id).maybeSingle();
  const project = data as Project | null;
  if (!project) notFound();

  // A managed office has its own manage screen; nothing residential below runs for it.
  if (project.kind === 'managed_office') {
    const [officeRank, officeProject, { data: officeOwner }, officeAllowance] = await Promise.all([
      projectRank(ctx, project),
      getOfficeProject(officeProjectsRepository(db), project.id),
      db.from('companies').select('slug').eq('id', project.company_id).maybeSingle(),
      canPublishProject(db, project.company_id, project.kind, project.id),
    ]);
    const officeHost = officeOwner ? tenantUrls(officeOwner.slug, (await headers()).get('host')).tenantHost : '';
    return (
      <OfficeManage
        project={project}
        rank={officeRank}
        officeProject={officeProject}
        tenantHost={officeHost}
        allowance={{
          used: officeAllowance.used + (project.is_published ? 1 : 0),
          cap: officeAllowance.cap,
          perKind: officeAllowance.perKind ?? false,
          kindLabel: KIND_LABEL[project.kind] ?? project.kind,
        }}
      />
    );
  }

  // The public link points at the TENANT host, not the admin host it is clicked
  // from — the company slug is the subdomain, never a path segment.
  const { data: owner } = await db
    .from('companies').select('slug').eq('id', project.company_id).maybeSingle();
  const host = (await headers()).get('host');
  const tenantHost = owner ? tenantUrls(owner.slug, host).tenantHost : '';

  const [
    bundle, rank, { data: docRows }, { data: chargeRows }, allowanceRaw,
    { data: phaseRows }, { data: blockRows },
  ] = await Promise.all([
    getProjectBundle(db, project),
    projectRank(ctx, project),
    db.from('project_documents').select('*').eq('project_id', project.id).order('display_order'),
    db.from('charge_templates').select('*').eq('project_id', project.id).order('display_order'),
    // The plan allowance, read once here. It is charged at PUBLISHING now, not
    // at creation, so this is the only screen that needs it.
    canPublishProject(db, project.company_id, project.kind, project.id),
    // Phases and blocks are StructureEditor's, but reading them here saves it a
    // client fetch and the flash of an empty list on first paint.
    db.from('phases').select('*').eq('project_id', project.id).order('display_order'),
    db.from('blocks').select('*').eq('project_id', project.id).order('display_order'),
  ]);

  const documents = (docRows as ProjectDocument[] | null) ?? [];
  const charges = (chargeRows as ChargeTemplate[] | null) ?? [];
  const phases = (phaseRows as Phase[] | null) ?? [];
  const blocks = (blockRows as Block[] | null) ?? [];
  const canEdit = rank >= CAN_WRITE_RANK;
  const plots = isPlotted(project);

  const layers = buildLayers({
    project,
    buildings: bundle.buildings,
    units: bundle.units,
    shapes: bundle.shapes,
    documents: documents.length,
    charges: charges.length,
    phases: phases.length,
  });

  /**
   * `canPublishProject` deliberately excludes this project from its count, so
   * the answer stays true whichever way the toggle is about to move. The panel
   * prints where the ACCOUNT stands, which includes this one when it is live.
   */
  const allowance: PublishAllowance = {
    used: allowanceRaw.used + (project.is_published ? 1 : 0),
    cap: allowanceRaw.cap,
    perKind: allowanceRaw.perKind ?? false,
    kindLabel: KIND_LABEL[project.kind] ?? project.kind,
  };

  // How many polygons sit on the SITE PLAN. Replacing that image rescales them.
  const sitePlanShapes = bundle.shapes.filter((s) => s.floor_id === null).length;

  // Charge overrides exist per unit; deleting a template cascades to them.
  const overrideCount: Record<string, number> = {};
  if (charges.length) {
    const { data: overrideRows } = await db
      .from('charge_overrides')
      .select('template_id')
      .in('template_id', charges.map((c) => c.id));
    for (const row of overrideRows ?? []) {
      const key = row.template_id;
      if (key) overrideCount[key] = (overrideCount[key] ?? 0) + 1;
    }
  }

  /**
   * The area the charges preview prices against. A real unit's, so the number
   * is one they recognise; the median rather than the mean because one 4,800 ft²
   * penthouse should not decide what a 1,200 ft² catalogue looks like.
   */
  const areas = bundle.units
    .map((u) => Number(u.area_sqft) || 0)
    .filter((a) => a > 0)
    .sort((a, b) => a - b);
  const exampleArea = areas.length ? Math.round(areas[Math.floor(areas.length / 2)]) : 1000;

  /**
   * With no layer asked for, open the first one that is not finished — "what is
   * next" is the answer this screen exists to give, so it gives it by simply
   * being on that step. On a phone the list comes first instead: the whole path
   * is worth seeing before any one part of it.
   */
  const explicit = Boolean(asked && KEYS.includes(asked as LayerKey));
  const active: LayerKey = explicit
    ? (asked as LayerKey)
    : (layers.find((l) => !l.record && l.state !== 'done')?.key ?? 'details');

  const current = layers.find((l) => l.key === active)!;
  const base = `/admin/projects/${project.id}`;
  const maptilerKey = process.env.NEXT_PUBLIC_MAPTILER_KEY ?? '';

  /**
   * Where an empty inventory actually sends you, and it is not the same answer
   * for the two kinds. A PLOT is created by drawing it — there is no other way
   * in — so the button goes straight into the polygon editor, unless mapping is
   * itself waiting on a site plan, in which case that is a dead end and the
   * real next step is the thing it is waiting for. A flat comes from the
   * structure: buildings, floors, then generate.
   */
  const mapping = layers.find((l) => l.key === 'mapping')!;
  const startInventory = plots
    ? mapping.needs
      ? { href: `${base}?layer=${mapping.needs.key}`, label: `Go to ${mapping.needs.label}` }
      : { href: `${base}/mapping`, label: 'Draw the first plot' }
    : { href: `${base}?layer=structure`, label: 'Go to Structure' };

  return (
    <div className={`pj-page min-h-full`}>

      <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
        <Link href="/admin/projects" className="pj-btn pj-btn-quiet -ml-1.5 mb-5">
          <span aria-hidden>←</span> Projects
        </Link>

        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="pj-title-lg">{project.name}</h1>
            <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="pj-num pj-micro">/{project.slug}</span>
              <span className="pj-micro">{KIND_LABEL[project.kind] ?? project.kind}</span>
              {!project.is_published && <span className="pj-meta font-semibold">Draft</span>}
            </p>
          </div>
          {project.is_published && tenantHost && (
            <a
              href={`${tenantHost.startsWith('localhost') ? 'http' : 'https'}://${tenantHost}/${project.slug}`}
              target="_blank"
              rel="noreferrer"
              className="pj-btn pj-btn-ghost"
            >
              View site<span aria-hidden> ↗</span>
            </a>
          )}
        </header>

        <div className="mt-8 grid gap-x-10 gap-y-8 lg:grid-cols-[268px_minmax(0,1fr)] lg:items-start">
          <LayerNav
            layers={layers}
            active={active}
            base={base}
            className={`order-1 ${explicit ? 'hidden lg:block' : ''} lg:sticky lg:top-8`}
          />

          <section className={`order-2 min-w-0 ${explicit ? '' : 'hidden lg:block'}`}>
            <Link href={base} className="pj-btn pj-btn-quiet -ml-1.5 mb-3 lg:hidden">
              <span aria-hidden>←</span> All steps
            </Link>

            <h2 className="pj-title">{current.label}</h2>

            {current.needs && (
              <p className="pj-meta mt-2">
                {current.detail}.{' '}
                <Link href={`${base}?layer=${current.needs.key}`} className="pj-link font-medium">
                  Go to {current.needs.label}
                </Link>
              </p>
            )}

            <div className="mt-6">
              {(active === 'details' || active === 'location' || active === 'site-plan'
                || active === 'media') && (
                <ProjectFields
                  project={project}
                  section={active}
                  canEdit={canEdit}
                  tenantHost={tenantHost}
                  maptilerKey={maptilerKey}
                  sitePlanShapes={sitePlanShapes}
                />
              )}

              {active === 'pricing' && (
                <div className="flex max-w-[720px] flex-col gap-8">
                  <ProjectFields
                    project={project}
                    section="pricing"
                    canEdit={canEdit}
                    tenantHost={tenantHost}
                    maptilerKey={maptilerKey}
                  />
                  <div className="border-t border-[color:var(--pj-line)] pt-6">
                    <h3 className="pj-h3">Charges</h3>
                    <p className="pj-hint mt-1">
                      Each one a line on the buyer&rsquo;s price, never folded into the rate.
                    </p>
                    <div className="mt-4">
                      <ChargesEditor
                        project={project}
                        templates={charges}
                        overrides={overrideCount}
                        exampleArea={exampleArea}
                        canEdit={canEdit}
                      />
                    </div>
                  </div>
                </div>
              )}

              {active === 'publish' && (
                <PublishPanel
                  project={project}
                  canEdit={canEdit}
                  tenantHost={tenantHost}
                  allowance={allowance}
                  missing={unfinished(layers)}
                  base={base}
                />
              )}

              {active === 'structure' && (
                <div className="flex flex-col gap-8">
                  <ProjectFields
                    project={project}
                    section="numbering"
                    canEdit={canEdit}
                    tenantHost={tenantHost}
                    maptilerKey={maptilerKey}
                  />
                  {/* One mount for both kinds. StructureEditor branches on
                      project.kind itself and prints its own Phases / Blocks /
                      Buildings headings, so a wrapper heading here would stack
                      a second title on top of its first one. */}
                  <div className="border-t border-[color:var(--pj-line)] pt-6">
                    <StructureEditor
                      project={project}
                      buildings={bundle.buildings}
                      units={bundle.units}
                      canEdit={canEdit}
                      phases={phases}
                      blocks={blocks}
                    />
                  </div>
                </div>
              )}

              {active === 'inventory' && (
                <div className="flex max-w-[720px] flex-col gap-5">
                  {bundle.units.length > 0 ? (
                    <>
                      <StatusBar units={bundle.units} />
                      <div className="flex flex-wrap items-center gap-3">
                        <Link href={`${base}/inventory`} className="pj-btn">Open the table</Link>
                        {plots && canEdit && !mapping.needs && (
                          <Link href={`${base}/mapping`} className="pj-btn pj-btn-ghost">
                            Draw more plots
                          </Link>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="pj-lead">
                        {plots
                          ? 'A plot is created by drawing it on the site plan. There is no other way in.'
                          : 'Add a building and its floors, then generate the units.'}
                      </p>
                      {canEdit && (
                        <div>
                          <Link href={startInventory.href} className="pj-btn">
                            {startInventory.label}
                          </Link>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {active === 'mapping' && (
                <div className="flex max-w-[720px] flex-col gap-5">
                  {/* When blocked, the reason and the way out are already
                      printed above the panel — don't say it twice. */}
                  {!current.needs && (
                    <p className="pj-lead">
                      {current.detail}
                      {plots ? '. Every polygon you draw creates the plot it belongs to.' : '.'}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3">
                    {canEdit && !current.needs && (
                      <Link href={`${base}/mapping`} className="pj-btn">Open the editor</Link>
                    )}
                    {!canEdit && (
                      <p className="pj-meta">
                        Drawing is an editor action. Your role can change status and view inventory.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {active === 'documents' && (
                <ProjectDocuments project={project} documents={documents} canEdit={canEdit} />
              )}

              {/* Rank 4 only (owner or staff): that is who RLS `projects_owner_delete` lets delete. */}
              {active === 'publish' && rank >= 4 && (
                <div className="mt-10 border-t border-[color:var(--pj-line)] pt-6">
                  <DeleteProject project={project} />
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/**
 * The inventory at a glance, in the five locked status colours — the same
 * colours the public site, the map and the polygon editor use, so a bar here
 * and a plot there are read the same way.
 */
function StatusBar({ units }: { units: { status: string }[] }) {
  if (units.length === 0) return null;
  const counts = UNIT_STATUSES.map((s) => ({
    status: s,
    n: units.filter((u) => u.status === s).length,
  })).filter((c) => c.n > 0);

  return (
    <div>
      <span className="flex h-[7px] w-full max-w-[420px] overflow-hidden rounded-sm bg-[color:var(--pj-line-soft)]">
        {counts.map((c) => (
          <i
            key={c.status}
            className="block h-full"
            style={{ width: `${(c.n / units.length) * 100}%`, background: STATUS_COLOR[c.status as never] }}
          />
        ))}
      </span>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5">
        {counts.map((c) => (
          <div key={c.status} className="flex items-baseline gap-2">
            <dt className="pj-micro">{STATUS_LABEL[c.status as never]}</dt>
            <dd className="pj-num m-0 text-[13px] font-medium">{c.n}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
