import type { SupabaseClient } from '@supabase/supabase-js';
import type { Block, Building, Database, Floor, Project, Unit, UnitShape } from '@/types/db';
import type { OfficeBlock, OfficeBuilding, OfficeFloor, OfficeLease, OfficeModel, OfficeProject, OfficeUnit } from '@/types/office';

/**
 * Loads one managed-office project's model. Everything is read BY PROJECT —
 * never company-wide (unit_shapes has no project_id, so shapes are fetched by
 * their unit ids in chunks). Runs on the caller's client, so RLS decides what
 * comes back: leases simply return nothing for viewers and the public.
 */

export type OfficeModelRepository = {
  loadModel(projectId: string): Promise<OfficeModel | null>;
  listLeases(projectId: string): Promise<OfficeLease[]>;
};

type Db = SupabaseClient<Database>;
const PAGE = 1000; // PostgREST's default max rows per request
// Every paged query ends its ORDER BY with a unique column: LIMIT/OFFSET over
// tied sort keys may repeat or skip rows from one page to the next.
const ID_CHUNK = 200;

/** Reads every row of a query, a page at a time. */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data as T[] | null) ?? [];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export function officeModelRepository(db: Db): OfficeModelRepository {
  return {
    async loadModel(projectId) {
      const [{ data: project }, { data: office }] = await Promise.all([
        db.from('projects').select('*').eq('id', projectId).maybeSingle(),
        db.from('office_projects').select('*').eq('project_id', projectId).maybeSingle(),
      ]);
      if (!project || !office) return null;

      const [blocks, buildings, officeBuildings, floors, units, officeUnits, officeFloors, officeBlocks] = await Promise.all([
        all<Block>((a, b) => db.from('blocks').select('*').eq('project_id', projectId).order('display_order').order('id').range(a, b)),
        all<Building>((a, b) => db.from('buildings').select('*').eq('project_id', projectId).order('display_order').order('id').range(a, b)),
        all<OfficeBuilding>((a, b) => db.from('office_buildings').select('*').eq('project_id', projectId).order('building_id').range(a, b)),
        all<Floor>((a, b) => db.from('floors').select('*').eq('project_id', projectId).order('level').order('id').range(a, b)),
        all<Unit>((a, b) => db.from('units').select('*').eq('project_id', projectId).order('identifier').order('id').range(a, b)),
        all<OfficeUnit>((a, b) => db.from('office_units').select('*').eq('project_id', projectId).order('unit_id').range(a, b)),
        all<OfficeFloor>((a, b) => db.from('office_floors').select('*').eq('project_id', projectId).order('floor_id').range(a, b)),
        all<OfficeBlock>((a, b) => db.from('office_blocks').select('*').eq('project_id', projectId).order('block_id').range(a, b)),
      ]);

      const shapes: UnitShape[] = [];
      for (let i = 0; i < units.length; i += ID_CHUNK) {
        const ids = units.slice(i, i + ID_CHUNK).map((u) => u.id);
        shapes.push(...await all<UnitShape>((a, b) => db.from('unit_shapes').select('*').in('unit_id', ids).order('id').range(a, b)));
      }

      return {
        project: project as Project,
        office: office as OfficeProject,
        blocks, buildings, officeBuildings, floors, units, shapes, officeUnits, officeFloors, officeBlocks,
      };
    },

    async listLeases(projectId) {
      return all<OfficeLease>((a, b) => db.from('office_leases').select('*').eq('project_id', projectId).order('id').range(a, b));
    },
  };
}
