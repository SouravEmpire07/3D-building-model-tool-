import type { Pt } from '@/lib/office/geometry';
import { outlineProblem } from '@/lib/office/outline';
import type { ActionResult } from '@/types/office';
import type { OfficeEditorRepository, TowerKind } from '../repositories/office-editor.repository';
import { isRepoError, type RepoError } from '../repositories/office-projects.repository';

/**
 * Business rules for the managed-office editor. No Supabase here: the
 * repository is passed in, so the same rules run in a server action and in a
 * unit test. Outlines arrive in SITE PIXELS (the pad converts presets from
 * metres before sending). Every input carries its projectId so the action can
 * refresh the right pages.
 */

const SENTENCES: Record<string, string> = {
  has_units: 'Some of those floors have units. Remove the units first.',
  amenity_has_units: 'This tower has units. Delete them before making it an amenity, or they would stay lettable.',
  aspect: 'This image has different proportions from the current site plan, so the outlines cannot follow it. Use an image of the same area.',
  needs_import: 'Towers are already drawn on the grid. Use "Bring in a site plan" to line them up with it.',
  has_image: 'This compound uses a site plan image; its size comes from the image.',
  bad_outline: 'Draw at least three corners.',
  bad_range: 'Those floors do not all exist on this tower.',
  bad_height: 'Floor height must be between 2 and 12 metres.',
  bad_scale: 'The scale must be greater than zero.',
  bad_image: 'That image could not be measured. Try another file.',
  bad_block: 'That building belongs to another project.',
  not_office: 'This is not a managed-office project.',
  needs_code: 'Give this tower a code first (Tower tab → Code), so its units can be named.',
  duplicate_unit: 'A unit with that name already exists in this project.',
  duplicate_code: 'Another tower in this project already uses that code.',
  has_leases: 'This unit has leases. Delete its leases first; lease history is kept on purpose.',
  bad_unit_number: 'A unit number is 1 to 4 letters or digits, like 01.',
  bad_code: 'A tower code is 1 to 8 letters or digits, like C4.',
  status_via_office: "Change an office unit's status from the office screens.",
};

/** A database or network error as a sentence a person can act on. */
export function readable(err: RepoError): string {
  const m = /OFFICE:([a-z_]+)/.exec(err.message);
  if (m) return SENTENCES[m[1]] ?? 'Could not save that change.';
  if (err.code === '42501' || /row-level security|permission denied/i.test(err.message)) {
    return 'Your role cannot edit this project.';
  }
  return err.message || 'Could not save that change.';
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

async function run(p: Promise<void | RepoError>): Promise<ActionResult<null>> {
  const r = await p;
  return isRepoError(r) ? fail(readable(r)) : { ok: true, data: null };
}

const round2 = (p: Pt[]): Pt[] => p.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
const isInt = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
const finite = (...n: number[]) => n.every((v) => Number.isFinite(v));

function name(raw: string, what: string): string | { error: string } {
  const t = raw.trim();
  if (!t) return { error: `Give the ${what} a name.` };
  if (t.length > 80) return { error: `Keep the ${what}'s name under 80 characters.` };
  return t;
}

function heightProblem(h: number): string | null {
  return Number.isFinite(h) && h >= 2 && h <= 12 ? null : SENTENCES.bad_height;
}

function countsProblem(basements: number, above: number): string | null {
  if (!isInt(basements, 0, 10)) return 'Basements must be a whole number from 0 to 10.';
  if (!isInt(above, 1, 200)) return 'Floors above ground must be a whole number from 1 to 200.';
  return null;
}

// ── Site ─────────────────────────────────────────────────────────────────────

export async function setGrid(repo: OfficeEditorRepository, i: { projectId: string; widthM: number; heightM: number }) {
  if (!finite(i.widthM, i.heightM) || i.widthM < 10 || i.heightM < 10 || i.widthM > 5000 || i.heightM > 5000) {
    return fail('Give the grid a width and depth between 10 and 5,000 metres.');
  }
  return run(repo.setGrid(i.projectId, i.widthM, i.heightM));
}

export async function setScale(repo: OfficeEditorRepository, i: { projectId: string; mPerPx: number }) {
  if (!(Number.isFinite(i.mPerPx) && i.mPerPx > 0)) return fail(SENTENCES.bad_scale);
  return run(repo.setScale(i.projectId, i.mPerPx));
}

type Image = { url: string; width: number; height: number };
const imageProblem = (i: Image) =>
  !i.url || !isInt(i.width, 1, 100000) || !isInt(i.height, 1, 100000) ? SENTENCES.bad_image : null;

export async function replaceSiteImage(repo: OfficeEditorRepository, i: { projectId: string } & Image) {
  const p = imageProblem(i);
  if (p) return fail(p);
  return run(repo.replaceSiteImage(i.projectId, i.url, i.width, i.height));
}

export async function importSiteImage(
  repo: OfficeEditorRepository,
  i: { projectId: string; mPerPx: number; dx: number; dy: number } & Image,
) {
  const p = imageProblem(i);
  if (p) return fail(p);
  if (!(Number.isFinite(i.mPerPx) && i.mPerPx > 0)) return fail('Set the scale from two points before saving.');
  if (!finite(i.dx, i.dy)) return fail('Could not read where the towers were moved to.');
  return run(repo.importSiteImage(i.projectId, i.url, i.width, i.height, i.mPerPx, i.dx, i.dy));
}

export async function moveAll(repo: OfficeEditorRepository, i: { projectId: string; dx: number; dy: number }) {
  if (!finite(i.dx, i.dy)) return fail('Could not read where the towers were moved to.');
  return run(repo.moveAll(i.projectId, i.dx, i.dy));
}

// ── Towers ───────────────────────────────────────────────────────────────────

type TowerFields = {
  projectId: string; blockId: string | null; name: string; kind: TowerKind; footprint: Pt[]; floorHeightM: number;
};

function towerProblem(i: TowerFields): string | null {
  const n = name(i.name, 'tower');
  if (typeof n !== 'string') return n.error;
  return outlineProblem(i.footprint) ?? heightProblem(i.floorHeightM);
}

export async function createTower(
  repo: OfficeEditorRepository,
  i: TowerFields & { basements: number; above: number },
): Promise<ActionResult<{ id: string }>> {
  const p = towerProblem(i) ?? countsProblem(i.basements, i.above);
  if (p) return fail(p);
  const r = await repo.createTower({
    projectId: i.projectId, blockId: i.blockId, name: i.name.trim(), kind: i.kind,
    footprint: round2(i.footprint), floorHeightM: i.floorHeightM, basements: i.basements, above: i.above,
  });
  return isRepoError(r) ? fail(readable(r)) : { ok: true, data: { id: r.id } };
}

export async function updateTower(repo: OfficeEditorRepository, i: TowerFields & { buildingId: string }) {
  const p = towerProblem(i);
  if (p) return fail(p);
  return run(repo.updateTower({
    buildingId: i.buildingId, blockId: i.blockId, name: i.name.trim(), kind: i.kind,
    footprint: round2(i.footprint), floorHeightM: i.floorHeightM,
  }));
}

export async function setFloorCount(
  repo: OfficeEditorRepository,
  i: { projectId: string; buildingId: string; basements: number; above: number },
) {
  const p = countsProblem(i.basements, i.above);
  if (p) return fail(p);
  return run(repo.setFloorCount(i.buildingId, i.basements, i.above));
}

export async function deleteTower(repo: OfficeEditorRepository, i: { projectId: string; buildingId: string }) {
  return run(repo.deleteTower(i.buildingId));
}

// ── Floors ───────────────────────────────────────────────────────────────────

/**
 * outline: a new outline for the range, 'base' to go back to the tower's base
 * outline, or null to leave outlines alone. height: metres, 'default' to go back
 * to the tower's height, or null to leave heights alone.
 */
export async function applyFloorRange(
  repo: OfficeEditorRepository,
  i: {
    projectId: string; buildingId: string; from: number; to: number;
    outline: Pt[] | 'base' | null; height: number | 'default' | null;
  },
): Promise<ActionResult<{ count: number }>> {
  if (!Number.isInteger(i.from) || !Number.isInteger(i.to)) return fail('Choose the floors by their level numbers.');
  const [from, to] = i.from <= i.to ? [i.from, i.to] : [i.to, i.from];
  if (Array.isArray(i.outline)) {
    const p = outlineProblem(i.outline);
    if (p) return fail(p);
  }
  if (typeof i.height === 'number') {
    const p = heightProblem(i.height);
    if (p) return fail(p);
  }
  if (i.outline === null && i.height === null) return fail('Choose an outline or a height to change.');
  const r = await repo.applyFloorRange({
    buildingId: i.buildingId, from, to,
    outline: Array.isArray(i.outline) ? round2(i.outline) : null, clearOutline: i.outline === 'base',
    height: typeof i.height === 'number' ? i.height : null, clearHeight: i.height === 'default',
  });
  return isRepoError(r) ? fail(readable(r)) : { ok: true, data: { count: r.count } };
}

export async function setFloorPlan(
  repo: OfficeEditorRepository,
  i: { projectId: string; floorId: string; url: string | null; width: number | null; height: number | null },
) {
  if (i.url !== null) {
    const p = imageProblem({ url: i.url, width: i.width ?? 0, height: i.height ?? 0 });
    if (p) return fail(p);
  }
  return run(repo.setFloorPlan(i.floorId, i.url, i.url ? i.width : null, i.url ? i.height : null));
}

export async function setFloorLabel(repo: OfficeEditorRepository, i: { projectId: string; floorId: string; label: string }) {
  const t = i.label.trim();
  if (!t || t.length > 20) return fail('A floor label is 1 to 20 characters, like G, 1 or Mezzanine.');
  return run(repo.setFloorLabel(i.floorId, t));
}

// ── Buildings (groups of towers) ─────────────────────────────────────────────

export async function createBlock(
  repo: OfficeEditorRepository,
  i: { projectId: string; companyId: string; name: string },
): Promise<ActionResult<{ id: string }>> {
  const n = name(i.name, 'building');
  if (typeof n !== 'string') return fail(n.error);
  const r = await repo.createBlock(i.projectId, i.companyId, n);
  return isRepoError(r) ? fail(readable(r)) : { ok: true, data: { id: r.id } };
}

export async function renameBlock(repo: OfficeEditorRepository, i: { projectId: string; blockId: string; name: string }) {
  const n = name(i.name, 'building');
  if (typeof n !== 'string') return fail(n.error);
  return run(repo.renameBlock(i.blockId, n));
}

export async function deleteBlock(repo: OfficeEditorRepository, i: { projectId: string; blockId: string }) {
  return run(repo.deleteBlock(i.blockId));
}

export async function reorderBlocks(repo: OfficeEditorRepository, i: { projectId: string; ids: string[] }) {
  return run(repo.reorderBlocks(i.ids));
}

// ── Level details (placeholder fields, decision 26) ──────────────────────────

const text = (s: string | null | undefined) => (s ?? '').trim().slice(0, 2000) || null;
const list = (a: string[] | null | undefined) => {
  const v = (a ?? []).map((s) => s.trim()).filter(Boolean);
  return v.length ? v : null;
};
const amount = (n: number | null) => (n === null || (Number.isFinite(n) && n >= 0) ? n : NaN);

export async function saveBlockDetails(
  repo: OfficeEditorRepository,
  i: { projectId: string; blockId: string; description: string | null; amenities: string[] | null },
) {
  return run(repo.saveBlockDetails(i.blockId, { description: text(i.description), amenities: list(i.amenities) }));
}

export async function saveTowerDetails(
  repo: OfficeEditorRepository,
  i: {
    projectId: string; buildingId: string; description: string | null; totalAreaSqft: number | null;
    yearBuilt: number | null; amenities: string[] | null;
  },
) {
  const area = amount(i.totalAreaSqft);
  if (Number.isNaN(area)) return fail('Total area must be a number of square feet.');
  if (i.yearBuilt !== null && !isInt(i.yearBuilt, 1900, 2100)) return fail('Year built must be between 1900 and 2100.');
  return run(repo.saveTowerDetails(i.buildingId, {
    description: text(i.description), total_area_sqft: area, year_built: i.yearBuilt, amenities: list(i.amenities),
  }));
}

export async function saveFloorDetails(
  repo: OfficeEditorRepository,
  i: { projectId: string; floorId: string; description: string | null; lettableAreaSqft: number | null },
) {
  const area = amount(i.lettableAreaSqft);
  if (Number.isNaN(area)) return fail('Lettable area must be a number of square feet.');
  return run(repo.saveFloorDetails(i.floorId, { description: text(i.description), lettable_area_sqft: area }));
}
