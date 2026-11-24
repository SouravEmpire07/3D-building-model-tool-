import type { SupabaseClient } from '@supabase/supabase-js';
import type { Pt } from '@/lib/office/geometry';
import type { Database } from '@/types/db';
import type { OfficeFitOut, OfficeRentBasis, OfficeStatus, OfficeUnitType } from '@/types/office';
import type { RepoError } from './office-projects.repository';

/**
 * Unit writes for managed-office projects (Phase 4) — the only Supabase code
 * behind the Units tab and the 3D card's status menu. Request client, so RLS,
 * the viewer guard and the functions' write check decide. Single-row updates
 * ask for the changed row back: RLS turns a forbidden UPDATE into a silent
 * no-op, and zero rows must read as "not allowed", not "saved".
 */

export type NewUnit = { nn: string; polygon: Pt[]; unitType: OfficeUnitType; seatCapacity: number | null };
export type UnitDetails = {
  unit_type: OfficeUnitType; seat_capacity: number | null; cabins: number | null; meeting_rooms: number | null;
  fit_out: OfficeFitOut | null; asking_rent: number | null; asking_rent_basis: OfficeRentBasis | null;
  asking_deposit: number | null; available_from: string | null;
};

type Done = void | RepoError;

export type OfficeUnitsRepository = {
  createUnits(floorId: string, units: NewUnit[]): Promise<{ ids: string[] } | RepoError>;
  updateUnitShape(unitId: string, polygon: Pt[]): Promise<Done>;
  renameUnit(unitId: string, nn: string): Promise<Done>;
  deleteUnit(unitId: string): Promise<Done>;
  setTowerCode(buildingId: string, code: string): Promise<Done>;
  saveUnitDetails(unitId: string, d: UnitDetails): Promise<Done>;
  /** A number marks the area as typed; null goes back to the drawn area (recomputed). */
  setTypedArea(unitId: string, areaSqft: number | null): Promise<Done>;
  setUnitStatus(unitId: string, status: OfficeStatus): Promise<Done>;
};

const NO_ROWS: RepoError = { code: '42501', message: 'no rows changed' };

function done(r: { error: { code?: string; message: string } | null }): Done {
  if (r.error) return { code: r.error.code, message: r.error.message || 'Could not save that change.' };
}

function changed(r: { data: unknown[] | null; error: { code?: string; message: string } | null }): Done {
  if (r.error) return { code: r.error.code, message: r.error.message || 'Could not save that change.' };
  if (!r.data || r.data.length === 0) return NO_ROWS;
}

export function officeUnitsRepository(db: SupabaseClient<Database>): OfficeUnitsRepository {
  return {
    async createUnits(floorId, units) {
      const { data, error } = await db.rpc('office_create_units', {
        p_floor: floorId,
        p_units: units.map((u) => ({ nn: u.nn, polygon: u.polygon, unit_type: u.unitType, seat_capacity: u.seatCapacity })),
      });
      if (error || !data) return { code: error?.code, message: error?.message || 'Could not create the units.' };
      return { ids: data };
    },
    async updateUnitShape(unitId, polygon) {
      return done(await db.rpc('office_update_unit_shape', { p_unit: unitId, p_polygon: polygon }));
    },
    async renameUnit(unitId, nn) {
      return done(await db.rpc('office_rename_unit', { p_unit: unitId, p_nn: nn }));
    },
    async deleteUnit(unitId) {
      return done(await db.rpc('office_delete_unit', { p_unit: unitId }));
    },
    async setTowerCode(buildingId, code) {
      return done(await db.rpc('office_set_tower_code', { p_building: buildingId, p_code: code }));
    },
    async saveUnitDetails(unitId, d) {
      return changed(await db.from('office_units').update(d).eq('unit_id', unitId).select('unit_id'));
    },
    async setTypedArea(unitId, areaSqft) {
      const flag = changed(await db.from('office_units').update({ area_is_typed: areaSqft !== null })
        .eq('unit_id', unitId).select('unit_id'));
      if (flag) return flag;
      if (areaSqft !== null) {
        return changed(await db.from('units').update({ area_sqft: areaSqft }).eq('id', unitId).select('id'));
      }
      // Back to the drawn area: re-saving the current shape recomputes it.
      const { data: unit } = await db.from('units').select('floor_id').eq('id', unitId).maybeSingle();
      if (!unit?.floor_id) return;
      const { data: shape } = await db.from('unit_shapes').select('polygon')
        .eq('unit_id', unitId).eq('floor_id', unit.floor_id).eq('is_primary', true).maybeSingle();
      if (!shape) return;
      return done(await db.rpc('office_update_unit_shape', { p_unit: unitId, p_polygon: shape.polygon as Pt[] }));
    },
    async setUnitStatus(unitId, status) {
      return changed(await db.from('office_units').update({ office_status: status }).eq('unit_id', unitId).select('unit_id'));
    },
  };
}
