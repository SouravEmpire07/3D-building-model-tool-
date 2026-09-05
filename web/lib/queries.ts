import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Building, Company, Database, Floor, Project, Unit, UnitShape,
} from '@/types/db';

/**
 * Every read the inventory surfaces need, in one place.
 *
 * v1 scattered ten hand-written select strings across pages; adding a column
 * meant finding all ten. These are the only place a column list lives.
 */

export type Db = SupabaseClient<Database>;

export const PROJECT_COLUMNS =
  'id,company_id,slug,name,kind,description,latitude,longitude,identifier_pattern,' +
  'base_rate_per_sqft,floor_rise_per_sqft,floor_rise_from_level,rera_number,' +
  'thumbnail_url,hero_image_url,brochure_url,tile_images,site_plan_image_url,' +
  'site_plan_width,site_plan_height,map_overlay_image_url,geo_bounds,' +
  'is_published,map_view_enabled,created_at,updated_at';

export const UNIT_COLUMNS =
  'id,project_id,company_id,building_id,floor_id,number,identifier,type_label,status,' +
  'status_changed_at,status_changed_by,area_sqft,carpet_area_sqft,built_up_area_sqft,' +
  'bedrooms,facing,rate_override,total_price,interior_plan_url,tour_360_url,' +
  'width_ft,depth_ft,site_dimension,survey_number,boundaries_description,' +
  'created_at,updated_at';

export interface FloorWithCounts extends Floor {
  units: Unit[];
}

export interface BuildingWithFloors extends Building {
  floors: Floor[];
}

/** A project plus everything needed to render it — structure, units, shapes. */
export interface ProjectBundle {
  project: Project;
  buildings: BuildingWithFloors[];
  units: Unit[];
  shapes: UnitShape[];
}

export async function getCompanyBySlug(db: Db, slug: string): Promise<Company | null> {
  const { data } = await db.from('companies').select('*').eq('slug', slug).maybeSingle();
  return data ?? null;
}

export async function listProjects(db: Db, companyId: string): Promise<Project[]> {
  const { data } = await db
    .from('projects')
    .select(PROJECT_COLUMNS)
    .eq('company_id', companyId)
    .order('created_at', { ascending: true });
  return (data as Project[] | null) ?? [];
}

export async function getProjectBySlug(
  db: Db, companyId: string, slug: string,
): Promise<Project | null> {
  const { data } = await db
    .from('projects')
    .select(PROJECT_COLUMNS)
    .eq('company_id', companyId)
    .eq('slug', slug)
    .maybeSingle();
  return (data as Project | null) ?? null;
}

export async function getProjectBundle(db: Db, project: Project): Promise<ProjectBundle> {
  const [buildingsRes, unitsRes, shapesRes] = await Promise.all([
    db.from('buildings')
      .select('*,floors(*)')
      .eq('project_id', project.id)
      .order('display_order', { ascending: true }),
    db.from('units').select(UNIT_COLUMNS).eq('project_id', project.id).limit(5000),
    db.from('unit_shapes').select('*').eq('company_id', project.company_id).limit(10000),
  ]);

  const buildings = ((buildingsRes.data as BuildingWithFloors[] | null) ?? []).map((b) => ({
    ...b,
    floors: [...(b.floors ?? [])].sort((x, y) => x.level - y.level),
  }));

  const units = (unitsRes.data as Unit[] | null) ?? [];
  const unitIds = new Set(units.map((u) => u.id));
  // unit_shapes has no project_id, so it is fetched per company and narrowed here.
  const shapes = ((shapesRes.data as UnitShape[] | null) ?? []).filter((s) => unitIds.has(s.unit_id));

  return { project, buildings, units, shapes };
}

/** Availability tally for a set of units. */
export function availability(units: Unit[]): { available: number; total: number } {
  return {
    available: units.filter((u) => u.status === 'available').length,
    total: units.length,
  };
}
