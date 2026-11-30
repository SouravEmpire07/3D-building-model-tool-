import type { SupabaseClient } from '@supabase/supabase-js';
import type { Pt } from '@/lib/office/geometry';
import type { Database } from '@/types/db';
import type { RepoError } from './office-projects.repository';

/**
 * Editor writes for managed-office projects — the only Supabase code behind
 * the editor (layered pattern, decision 20). Runs on the REQUEST's client, so
 * RLS and the functions' own write check decide what the caller may change.
 *
 * Every multi-row change is one database function (migrations
 * 20261124120000_office_editor_site / 20261124121000_office_editor_towers);
 * only single-row edits (building names, labels, placeholder details) are
 * plain table writes.
 */

export type TowerKind = 'tower' | 'amenity';

export type NewTower = {
  projectId: string; blockId: string | null; name: string; kind: TowerKind;
  footprint: Pt[]; floorHeightM: number; basements: number; above: number;
};
export type TowerUpdate = {
  buildingId: string; blockId: string | null; name: string; kind: TowerKind;
  footprint: Pt[]; floorHeightM: number;
};
export type FloorRange = {
  buildingId: string; from: number; to: number;
  outline: Pt[] | null; clearOutline: boolean;
  height: number | null; clearHeight: boolean;
};
export type BlockDetails = { description: string | null; amenities: string[] | null };
export type TowerDetails = {
  description: string | null; total_area_sqft: number | null; year_built: number | null; amenities: string[] | null;
};
export type FloorDetails = { description: string | null; lettable_area_sqft: number | null };

type Done = void | RepoError;

export type OfficeEditorRepository = {
  setGrid(projectId: string, widthM: number, heightM: number): Promise<Done>;
  setScale(projectId: string, mPerPx: number): Promise<Done>;
  replaceSiteImage(projectId: string, url: string, width: number, height: number): Promise<Done>;
  importSiteImage(
    projectId: string, url: string, width: number, height: number, mPerPx: number, dx: number, dy: number,
  ): Promise<Done>;
  moveAll(projectId: string, dx: number, dy: number): Promise<Done>;
  createTower(row: NewTower): Promise<{ id: string } | RepoError>;
  updateTower(row: TowerUpdate): Promise<Done>;
  setFloorCount(buildingId: string, basements: number, above: number): Promise<Done>;
  deleteTower(buildingId: string): Promise<Done>;
  applyFloorRange(r: FloorRange): Promise<{ count: number } | RepoError>;
  setFloorPlan(floorId: string, url: string | null, width: number | null, height: number | null): Promise<Done>;
  createBlock(projectId: string, companyId: string, name: string): Promise<{ id: string } | RepoError>;
  renameBlock(blockId: string, name: string): Promise<Done>;
  deleteBlock(blockId: string): Promise<Done>;
  reorderBlocks(ids: string[]): Promise<Done>;
  setFloorLabel(floorId: string, label: string): Promise<Done>;
  saveBlockDetails(blockId: string, d: BlockDetails): Promise<Done>;
  saveTowerDetails(buildingId: string, d: TowerDetails): Promise<Done>;
  saveFloorDetails(floorId: string, d: FloorDetails): Promise<Done>;
};

type Res = { error: { code?: string; message: string } | null };

function done(r: Res): Done {
  if (r.error) return { code: r.error.code, message: r.error.message || 'Could not save that change.' };
}

const NO_ROWS: RepoError = { code: '42501', message: 'no rows changed' };

/**
 * A plain table write that row-level security blocks touches no rows and returns no error, so single-row writes
 * ask for their row back (`.select('id')`) and treat none as refused (same rule as office-units.repository).
 */
function changed(r: Res & { data: unknown[] | null }): Done {
  if (r.error) return done(r);
  if (!r.data || r.data.length === 0) return NO_ROWS;
}

export function officeEditorRepository(db: SupabaseClient<Database>): OfficeEditorRepository {
  return {
    async setGrid(projectId, widthM, heightM) {
      return done(await db.rpc('office_set_grid', { p_project: projectId, p_width_m: widthM, p_height_m: heightM }));
    },
    async setScale(projectId, mPerPx) {
      return done(await db.rpc('office_set_scale', { p_project: projectId, p_m_per_px: mPerPx }));
    },
    async replaceSiteImage(projectId, url, width, height) {
      return done(await db.rpc('office_replace_site_image', { p_project: projectId, p_url: url, p_width: width, p_height: height }));
    },
    async importSiteImage(projectId, url, width, height, mPerPx, dx, dy) {
      return done(await db.rpc('office_import_site_image', {
        p_project: projectId, p_url: url, p_width: width, p_height: height, p_m_per_px: mPerPx, p_dx: dx, p_dy: dy,
      }));
    },
    async moveAll(projectId, dx, dy) {
      return done(await db.rpc('office_move_all', { p_project: projectId, p_dx: dx, p_dy: dy }));
    },
    async createTower(t) {
      const { data, error } = await db.rpc('office_create_tower', {
        p_project: t.projectId, p_block: t.blockId, p_name: t.name, p_kind: t.kind, p_footprint: t.footprint,
        p_floor_height_m: t.floorHeightM, p_basements: t.basements, p_above: t.above,
      });
      if (error || !data) return { code: error?.code, message: error?.message || 'Could not create the tower.' };
      return { id: data };
    },
    async updateTower(t) {
      return done(await db.rpc('office_update_tower', {
        p_building: t.buildingId, p_name: t.name, p_block: t.blockId, p_kind: t.kind,
        p_footprint: t.footprint, p_floor_height_m: t.floorHeightM,
      }));
    },
    async setFloorCount(buildingId, basements, above) {
      return done(await db.rpc('office_set_floor_count', { p_building: buildingId, p_basements: basements, p_above: above }));
    },
    async deleteTower(buildingId) {
      return done(await db.rpc('office_delete_tower', { p_building: buildingId }));
    },
    async applyFloorRange(r) {
      const { data, error } = await db.rpc('office_apply_floor_range', {
        p_building: r.buildingId, p_from: r.from, p_to: r.to,
        p_outline: r.outline, p_clear_outline: r.clearOutline,
        p_height: r.height, p_clear_height: r.clearHeight,
      });
      if (error) return { code: error.code, message: error.message || 'Could not update those floors.' };
      return { count: Number(data) || 0 };
    },
    async setFloorPlan(floorId, url, width, height) {
      return done(await db.rpc('office_set_floor_plan', { p_floor: floorId, p_url: url, p_width: width, p_height: height }));
    },
    async createBlock(projectId, companyId, name) {
      const { data: last } = await db.from('blocks').select('display_order')
        .eq('project_id', projectId).order('display_order', { ascending: false }).limit(1).maybeSingle();
      const { data, error } = await db.from('blocks')
        .insert({ project_id: projectId, company_id: companyId, name, display_order: (last?.display_order ?? 0) + 1 })
        .select('id').single();
      if (error || !data) return { code: error?.code, message: error?.message || 'Could not add the building.' };
      const side = await db.from('office_blocks').insert({ block_id: data.id });
      if (side.error) return { code: side.error.code, message: side.error.message };
      return { id: data.id };
    },
    async renameBlock(blockId, name) {
      return changed(await db.from('blocks').update({ name }).eq('id', blockId).select('id'));
    },
    async deleteBlock(blockId) {
      return changed(await db.from('blocks').delete().eq('id', blockId).select('id'));
    },
    async reorderBlocks(ids) {
      for (let i = 0; i < ids.length; i++) {
        const r = changed(await db.from('blocks').update({ display_order: i + 1 }).eq('id', ids[i]).select('id'));
        if (r) return r;
      }
    },
    async setFloorLabel(floorId, label) {
      return changed(await db.from('floors').update({ label }).eq('id', floorId).select('id'));
    },
    async saveBlockDetails(blockId, d) {
      return done(await db.from('office_blocks').upsert({ block_id: blockId, ...d }, { onConflict: 'block_id' }));
    },
    async saveTowerDetails(buildingId, d) {
      return done(await db.from('office_buildings').upsert({ building_id: buildingId, ...d }, { onConflict: 'building_id' }));
    },
    async saveFloorDetails(floorId, d) {
      return done(await db.from('office_floors').upsert({ floor_id: floorId, ...d }, { onConflict: 'floor_id' }));
    },
  };
}
