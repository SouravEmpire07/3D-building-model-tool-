import type { BuildingWithFloors } from '@/lib/queries';
import type { Project, Unit, UnitShape } from '@/types/db';

/**
 * The setup, as layers — and where the project actually stands in each of them.
 *
 * TWO RULES, and both are the reason this file exists rather than a column on
 * `projects`:
 *
 *  1. STATE IS DERIVED, NEVER STORED. A "site plan done" flag drifts the first
 *     time someone deletes the image, and then the screen lies about the one
 *     thing it is for. Every answer below is read off the data itself.
 *
 *  2. THE ORDER IS A SUGGESTION. These come out in the sequence they usually
 *     happen, but nothing here gates anything: every layer is reachable at any
 *     time. `needs` is a note about what would make a layer USEFUL, not a lock.
 *
 * Layers differ by project type on purpose. A plotted project has no towers, so
 * it is never shown a building or floor layer; an apartment project's site plan
 * is where towers are placed, not plots, and its copy says so.
 */

export type LayerKey =
  | 'details' | 'location' | 'site-plan' | 'structure' | 'inventory'
  | 'mapping' | 'pricing' | 'media' | 'documents' | 'publish';

/** done = nothing missing · partial = started · todo = not begun · blocked = cannot work yet. */
export type LayerState = 'done' | 'partial' | 'todo' | 'blocked';

export type Layer = {
  key: LayerKey;
  label: string;
  state: LayerState;
  /** One line: what is there, or what is missing. Never a paragraph. */
  detail: string;
  /** Set when blocked — the layer that would unblock this one. */
  needs?: { key: LayerKey; label: string };
  /** Set when the layer's tool is a route of its own rather than a panel. */
  route?: 'inventory' | 'mapping';
  /** The record, not a step. Excluded from the progress count. */
  record?: boolean;
};

export type LayerInput = {
  project: Project;
  buildings: BuildingWithFloors[];
  units: Unit[];
  shapes: UnitShape[];
  documents: number;
  /** Rows in the project's charge catalogue. */
  charges: number;
  /** Launch/sales windows. A plotted project's whole structure is these. */
  phases: number;
};

/** Plots are drawn straight on the site plan; everything else has buildings. */
export function isPlotted(project: Project): boolean {
  return project.kind === 'plotted';
}

/** What a unit is called on this kind of project, in the client's own words. */
export function unitNoun(project: Project, plural = false): string {
  const one = isPlotted(project) ? 'plot' : 'unit';
  return plural ? `${one}s` : one;
}

const n = (v: number) => v.toLocaleString('en-IN');

export function buildLayers(input: LayerInput): Layer[] {
  const { project, buildings, units, shapes, documents, charges, phases } = input;
  const plots = isPlotted(project);
  const floors = buildings.flatMap((b) => b.floors);
  const planned = floors.filter((f) => f.plan_image_url).length;

  /**
   * Mapped is counted per (unit, SURFACE) pair, never per unit: a duplex drawn
   * upstairs is still undrawn downstairs, and a unit's polygon on the site plan
   * says nothing about its polygon on a floor.
   */
  const mapped = units.filter((u) =>
    shapes.some((s) => s.unit_id === u.id && s.floor_id === (u.floor_id ?? null)),
  ).length;

  const layers: Layer[] = [];

  layers.push({
    key: 'details',
    label: 'Details',
    state: 'done',
    detail: `/${project.slug}`,
    record: true,
  });

  // ── location ───────────────────────────────────────────────────────────
  const pinned = project.latitude != null && project.longitude != null;
  layers.push({
    key: 'location',
    label: 'Location & map',
    state: pinned ? (project.geo_bounds ? 'done' : 'partial') : 'todo',
    detail: !pinned
      ? 'Not pinned yet'
      : project.geo_bounds
        ? 'Pinned, and the plan is placed on the map'
        : 'Pinned — the plan is not on the map yet',
  });

  // ── site plan ──────────────────────────────────────────────────────────
  const hasPlan = Boolean(project.site_plan_image_url);
  const dims =
    project.site_plan_width && project.site_plan_height
      ? `${n(project.site_plan_width)} × ${n(project.site_plan_height)} px`
      : 'measured on upload';
  layers.push({
    key: 'site-plan',
    label: 'Site plan',
    state: hasPlan ? 'done' : 'todo',
    detail: hasPlan
      ? dims
      : plots
        ? 'No site plan yet — plots are drawn on it'
        : 'No site plan yet — towers are placed on it',
  });

  // ── structure ──────────────────────────────────────────────────────────
  if (plots) {
    /**
     * A plotted project has no towers, so its structure is the numbering
     * pattern and its PHASES — the launch windows plots are sold in. Phases
     * are optional: a single-launch layout needs none, so the layer is done
     * either way and simply says which of the two it has.
     */
    layers.push({
      key: 'structure',
      label: 'Numbering & phases',
      state: 'done',
      detail: phases
        ? `${project.identifier_pattern} · ${n(phases)} phase${phases === 1 ? '' : 's'}`
        : `${project.identifier_pattern} · no phases`,
    });
  } else {
    const towers = buildings.length;
    layers.push({
      key: 'structure',
      label: 'Structure',
      state: towers === 0 ? 'todo' : floors.length === 0 ? 'partial' : 'done',
      detail:
        towers === 0
          ? 'No buildings yet'
          : floors.length === 0
            ? `${n(towers)} building${towers === 1 ? '' : 's'} · no floors yet`
            : `${n(towers)} building${towers === 1 ? '' : 's'} · ${n(floors.length)} floors` +
              (planned < floors.length ? ` · ${n(planned)} with plans` : ''),
    });
  }

  // ── inventory ──────────────────────────────────────────────────────────
  const available = units.filter((u) => u.status === 'available').length;
  layers.push({
    key: 'inventory',
    label: 'Inventory',
    state: units.length === 0 ? 'todo' : 'done',
    detail:
      units.length === 0
        ? plots
          ? 'No plots yet — they are created as you draw them'
          : 'No units yet — add floors, then generate them'
        : `${n(units.length)} ${unitNoun(project, units.length !== 1)} · ${n(available)} available`,
    route: 'inventory',
  });

  // ── mapping ────────────────────────────────────────────────────────────
  // Blocked is about the SURFACE the units would be drawn on, not the kind:
  // a mixed project can have plots waiting on the site plan and flats waiting
  // on a floor plan at the same time.
  const onSite = units.some((u) => !u.floor_id);
  let mapNeeds: Layer['needs'];
  let mapWhy = '';

  if ((plots || onSite) && !hasPlan) {
    mapNeeds = { key: 'site-plan', label: 'Site plan' };
    mapWhy = 'Needs a site plan to draw on';
  } else if (!plots && floors.length === 0) {
    mapNeeds = { key: 'structure', label: 'Structure' };
    mapWhy = 'Needs a floor to draw on';
  } else if (!plots && planned === 0) {
    mapNeeds = { key: 'structure', label: 'Structure' };
    mapWhy = 'Needs a floor plan to draw on';
  }

  layers.push({
    key: 'mapping',
    label: 'Mapping',
    state: mapNeeds
      ? 'blocked'
      : units.length === 0
        ? 'todo'
        : mapped === 0
          ? 'todo'
          : mapped < units.length
            ? 'partial'
            : 'done',
    detail: mapNeeds
      ? mapWhy
      : units.length === 0
        ? plots
          ? 'Draw a plot to create it'
          : 'Nothing to draw yet'
        : `${n(mapped)} of ${n(units.length)} drawn`,
    needs: mapNeeds,
    route: 'mapping',
  });

  // ── pricing ────────────────────────────────────────────────────────────
  const rate = project.base_rate_per_sqft;
  const rise = Number(project.floor_rise_per_sqft) || 0;
  layers.push({
    key: 'pricing',
    label: 'Pricing',
    state: rate ? 'done' : 'todo',
    detail: rate
      ? `₹${n(Number(rate))}/ft²`
        + (!plots && rise ? ` · floor rise ₹${n(rise)}` : '')
        + (charges ? ` · ${n(charges)} charge${charges === 1 ? '' : 's'}` : ' · no charges')
      : 'No base rate yet',
  });

  // ── media ──────────────────────────────────────────────────────────────
  const media = [
    ['hero', project.hero_image_url],
    ['thumbnail', project.thumbnail_url],
    ['brochure', project.brochure_url],
  ] as const;
  const have = media.filter(([, v]) => v).map(([k]) => k);
  layers.push({
    key: 'media',
    label: 'Media',
    state: have.length === 0 ? 'todo' : have.length === media.length ? 'done' : 'partial',
    detail:
      have.length === 0
        ? 'Nothing uploaded'
        : have.length === media.length
          ? 'Hero, thumbnail, brochure'
          : `${have.join(', ')} — no ${media.filter(([, v]) => !v).map(([k]) => k).join(', ')}`,
  });

  // ── documents ──────────────────────────────────────────────────────────
  layers.push({
    key: 'documents',
    label: 'Documents',
    state: documents === 0 ? 'todo' : 'done',
    detail: documents === 0 ? 'None' : `${n(documents)} file${documents === 1 ? '' : 's'}`,
  });

  // ── publish ────────────────────────────────────────────────────────────
  layers.push({
    key: 'publish',
    label: 'Publish',
    state: project.is_published ? 'done' : 'todo',
    detail: project.is_published
      ? project.map_view_enabled ? 'Live · on the map' : 'Live · not on the map'
      : 'Draft — not on your site',
  });

  return layers;
}

/** How far along the setup is. The record is not a step, so it does not count. */
export function progress(layers: Layer[]): { done: number; total: number } {
  const steps = layers.filter((l) => !l.record);
  return { done: steps.filter((l) => l.state === 'done').length, total: steps.length };
}

/**
 * What is still open, for the readiness line on Publish.
 *
 * Publish is excluded — it is the layer asking the question — and so is the
 * record. This is a summary, never a gate: a developer with a teaser page and
 * no site plan yet is a normal customer, and nothing here stops them going
 * live.
 */
export function unfinished(layers: Layer[]): { key: LayerKey; label: string }[] {
  return layers
    .filter((l) => !l.record && l.key !== 'publish' && l.state !== 'done')
    .map((l) => ({ key: l.key, label: l.label }));
}
