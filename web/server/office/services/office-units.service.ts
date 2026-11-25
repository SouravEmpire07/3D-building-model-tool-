import type { Pt } from '@/lib/office/geometry';
import { outlineProblem } from '@/lib/office/outline';
import type { ActionResult, OfficeFitOut, OfficeRentBasis, OfficeStatus, OfficeUnitType } from '@/types/office';
import type { OfficeUnitsRepository } from '../repositories/office-units.repository';
import { isRepoError, type RepoError } from '../repositories/office-projects.repository';
import { readable } from './office-editor.service';

/**
 * Rules for managed-office units and their status (Phase 4). No Supabase here.
 * Polygons arrive in FLOOR-PLAN pixels. Every input carries projectId so the
 * action can refresh the project's pages.
 */

const STATUSES: OfficeStatus[] = ['available', 'reserved', 'occupied', 'notice', 'blocked'];
const TYPES: OfficeUnitType[] = ['whole_floor', 'part_floor', 'suite', 'open_seating'];
const FIT_OUTS: OfficeFitOut[] = ['bare_shell', 'warm_shell', 'fitted', 'managed'];
const BASES: OfficeRentBasis[] = ['per_seat_month', 'per_sqft_month'];
const NN = /^[A-Za-z0-9]{1,4}$/;
const CODE = /^[A-Za-z0-9]{1,8}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
async function run(p: Promise<void | RepoError>): Promise<ActionResult<null>> {
  const r = await p;
  return isRepoError(r) ? fail(readable(r)) : { ok: true, data: null };
}
const round1 = (p: Pt[]): Pt[] => p.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
const count = (n: number | null) => n === null || (Number.isInteger(n) && n >= 0 && n <= 100000);
const money = (n: number | null) => n === null || (Number.isFinite(n) && n >= 0);
/** asking_deposit is whole months of rent, 0–36 (P8). */
const months = (n: number | null) => n === null || (Number.isInteger(n) && n >= 0 && n <= 36);

export async function createUnits(
  repo: OfficeUnitsRepository,
  i: { projectId: string; floorId: string; units: { nn: string; polygon: Pt[]; unitType: OfficeUnitType; seatCapacity: number | null }[] },
): Promise<ActionResult<{ ids: string[] }>> {
  if (i.units.length === 0 || i.units.length > 100) return fail('Create between 1 and 100 units at a time.');
  for (const u of i.units) {
    if (!NN.test(u.nn)) return fail('A unit number is 1 to 4 letters or digits, like 01.');
    const p = outlineProblem(u.polygon);
    if (p) return fail(p);
    if (!TYPES.includes(u.unitType)) return fail('Choose a unit type.');
    if (!count(u.seatCapacity)) return fail('Seats must be a whole number of 0 or more.');
  }
  const r = await repo.createUnits(i.floorId, i.units.map((u) => ({ ...u, nn: u.nn.toUpperCase(), polygon: round1(u.polygon) })));
  return isRepoError(r) ? fail(readable(r)) : { ok: true, data: { ids: r.ids } };
}

export async function updateUnitShape(repo: OfficeUnitsRepository, i: { projectId: string; unitId: string; polygon: Pt[] }) {
  const p = outlineProblem(i.polygon);
  if (p) return fail(p);
  return run(repo.updateUnitShape(i.unitId, round1(i.polygon)));
}

export async function renameUnit(repo: OfficeUnitsRepository, i: { projectId: string; unitId: string; nn: string }) {
  if (!NN.test(i.nn.trim())) return fail('A unit number is 1 to 4 letters or digits, like 01.');
  return run(repo.renameUnit(i.unitId, i.nn.trim().toUpperCase()));
}

export async function deleteUnit(repo: OfficeUnitsRepository, i: { projectId: string; unitId: string }) {
  return run(repo.deleteUnit(i.unitId));
}

export async function setTowerCode(repo: OfficeUnitsRepository, i: { projectId: string; buildingId: string; code: string }) {
  const c = i.code.trim();
  if (!CODE.test(c)) return fail('A tower code is 1 to 8 letters or digits, like C4.');
  return run(repo.setTowerCode(i.buildingId, c.toUpperCase()));
}

export async function saveUnitDetails(
  repo: OfficeUnitsRepository,
  i: {
    projectId: string; unitId: string; unitType: OfficeUnitType; seatCapacity: number | null; cabins: number | null;
    meetingRooms: number | null; fitOut: OfficeFitOut | null; askingRent: number | null;
    askingRentBasis: OfficeRentBasis | null; askingDeposit: number | null; availableFrom: string | null;
    typedAreaSqft: number | null;
  },
): Promise<ActionResult<null>> {
  if (!TYPES.includes(i.unitType)) return fail('Choose a unit type.');
  if (!count(i.seatCapacity) || !count(i.cabins) || !count(i.meetingRooms)) {
    return fail('Seats, cabins and meeting rooms are whole numbers of 0 or more.');
  }
  if (i.fitOut !== null && !FIT_OUTS.includes(i.fitOut)) return fail('Choose a fit-out.');
  if (!money(i.askingRent)) return fail('Rent is an amount of 0 or more.');
  if (!months(i.askingDeposit)) return fail('The deposit is a whole number of months, 0 to 36.');
  if (i.askingRentBasis !== null && !BASES.includes(i.askingRentBasis)) return fail('Choose how the rent is quoted.');
  if (i.availableFrom !== null && !DATE.test(i.availableFrom)) return fail('Type the date as YYYY-MM-DD.');
  if (i.typedAreaSqft !== null && !(Number.isFinite(i.typedAreaSqft) && i.typedAreaSqft > 0)) {
    return fail('The area must be greater than zero.');
  }
  const d = await repo.saveUnitDetails(i.unitId, {
    unit_type: i.unitType, seat_capacity: i.seatCapacity, cabins: i.cabins, meeting_rooms: i.meetingRooms,
    fit_out: i.fitOut, asking_rent: i.askingRent, asking_rent_basis: i.askingRentBasis,
    asking_deposit: i.askingDeposit, available_from: i.availableFrom,
  });
  if (isRepoError(d)) return fail(readable(d));
  return run(repo.setTypedArea(i.unitId, i.typedAreaSqft === null ? null : Math.round(i.typedAreaSqft)));
}

/** Viewers and up (the database guard lets a viewer change status only). */
export async function setUnitStatus(repo: OfficeUnitsRepository, i: { projectId: string; unitId: string; status: OfficeStatus }) {
  if (!STATUSES.includes(i.status)) return fail('Choose a status.');
  return run(repo.setUnitStatus(i.unitId, i.status));
}
