import { createClient as createRawClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  Building, Company, Database, Floor, Project, ProjectDocument, Unit, UnitShape,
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
  'id,project_id,company_id,building_id,floor_id,phase_id,number,identifier,type_label,status,' +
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

/** Units of one project — the landing page's stats and the map page's non-bundle needs. */
export async function listUnitsForProject(db: Db, projectId: string): Promise<Unit[]> {
  const { data } = await db
    .from('units')
    .select(UNIT_COLUMNS)
    .eq('project_id', projectId)
    .limit(5000);
  return (data as Unit[] | null) ?? [];
}

export async function getProjectDocuments(db: Db, projectId: string): Promise<ProjectDocument[]> {
  const { data } = await db
    .from('project_documents')
    .select('*')
    .eq('project_id', projectId)
    .order('display_order', { ascending: true });
  return (data as ProjectDocument[] | null) ?? [];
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

/** Cheapest all-in price in a set of units, or 0 when there is none priced yet. */
export function cheapestPrice(units: Unit[]): number {
  const priced = units.map((u) => Number(u.total_price) || 0).filter((n) => n > 0);
  return priced.length ? Math.min(...priced) : 0;
}

export interface GalleryImageLike { url: string; alt?: string | null }

/**
 * `projects.tile_images` is JSONB with no fixed shape yet (no admin uploader
 * writes it as of this build) — accepts bare URL strings or `{url, alt}`
 * objects and ignores anything else, so a malformed value degrades to an
 * empty gallery rather than a crash.
 */
export function projectGalleryImages(project: Project): GalleryImageLike[] {
  const raw = project.tile_images;
  if (!Array.isArray(raw)) return [];
  const out: GalleryImageLike[] = [];
  for (const item of raw) {
    if (typeof item === 'string') { out.push({ url: item }); continue; }
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      if (typeof rec.url === 'string') {
        out.push({ url: rec.url, alt: typeof rec.alt === 'string' ? rec.alt : null });
      }
    }
  }
  return out;
}

// ── Tables not yet in types/db.ts's `Database` generic ────────────────────
// `unit_images` / `unit_documents` exist in the DB (see the v2 foundation
// migration, "Media, documents, map furniture") but the Database generic in
// types/db.ts doesn't declare them yet, so a typed `Db` rejects their table
// names at compile time. Same situation already noted in DocumentList.tsx's
// unitDocumentItems() and api/docs/[id]/route.ts: a second anon client,
// untyped ONLY for this reason — it still uses the anon key, so RLS applies
// exactly as it does through `Db`.

export type UnitImage = {
  id: string; unit_id: string; company_id: string;
  image_url: string; display_order: number; created_at: string;
};

export type UnitDocument = {
  id: string; unit_id: string; company_id: string;
  display_name: string; file_url: string; created_at: string;
};

function untypedAnonClient() {
  return createRawClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  );
}

export async function getUnitImages(unitId: string): Promise<UnitImage[]> {
  const { data } = await untypedAnonClient()
    .from('unit_images')
    .select('*')
    .eq('unit_id', unitId)
    .order('display_order', { ascending: true });
  return (data as UnitImage[] | null) ?? [];
}

export async function getUnitDocuments(unitId: string): Promise<UnitDocument[]> {
  const { data } = await untypedAnonClient()
    .from('unit_documents')
    .select('*')
    .eq('unit_id', unitId)
    .order('created_at', { ascending: true });
  return (data as UnitDocument[] | null) ?? [];
}
