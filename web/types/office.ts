/**
 * Types for the managed-office side tables (docs/managed-office/05-database-schema.md).
 *
 * Each office table is a one-to-one side table of an existing row (project,
 * block, building, floor, unit), or a staff-only lease table. Row types are
 * `type` aliases, never interfaces: supabase-js generics need the implicit
 * index signature an interface lacks.
 */

/** What every office server action returns: never throws for an expected refusal. */
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

export type OfficeStatus    = 'available' | 'reserved' | 'occupied' | 'notice' | 'blocked';
export type OfficeUnitType  = 'whole_floor' | 'part_floor' | 'suite' | 'open_seating';
export type OfficeRentBasis = 'per_seat_month' | 'per_sqft_month';
export type OfficeFitOut    = 'bare_shell' | 'warm_shell' | 'fitted' | 'managed';

// ── Public-safe (readable by anyone once the project is published) ─────────

/** Compound-level settings. One row per managed-office project. */
export type OfficeProject = {
  project_id: string;
  company_id: string;
  /** Metres per drawn pixel on the site plan or blank grid. */
  site_m_per_px: number;
  /** True once the scale was set from two points on the plan, or typed as a blank grid. */
  site_scale_calibrated: boolean;
  amenities: string[] | null;
  /**
   * Road centre lines for the 3D view, in site pixels: `{ source, roads: [{ k, p }] }`.
   * Null = no road data (the viewer draws a generated perimeter road). Untrusted shape:
   * always read it through `parseRoads` (lib/office/landscape.ts).
   */
  site_roads?: unknown;
  updated_at: string;
};

/** Building level (side table of `blocks`). Fields are placeholders (decision 26). */
export type OfficeBlock = {
  block_id: string;
  project_id: string;
  company_id: string;
  description: string | null;
  amenities: string[] | null;
  updated_at: string;
};

/** Tower level (side table of `buildings`). Fields are placeholders (decision 26). */
export type OfficeBuilding = {
  building_id: string;
  project_id: string;
  company_id: string;
  description: string | null;
  total_area_sqft: number | null;
  year_built: number | null;
  amenities: string[] | null;
  /** Short tower code used in unit names CODE-FFNN (Phase 4). */
  code: string | null;
  updated_at: string;
};

/** Floor level (side table of `floors`). Fields are placeholders (decision 26). */
export type OfficeFloor = {
  floor_id: string;
  project_id: string;
  company_id: string;
  description: string | null;
  lettable_area_sqft: number | null;
  /** This floor's height in metres; null = the tower's `buildings.floor_height_m`. */
  floor_height_m: number | null;
  updated_at: string;
};

/**
 * Unit level (side table of `units`). Public once published, so it carries no
 * occupancy: seats occupied is derived from leases and is staff-only (decision 12).
 */
export type OfficeUnit = {
  unit_id: string;
  project_id: string;
  company_id: string;
  office_status: OfficeStatus;
  status_changed_at: string;
  available_from: string | null;
  unit_type: OfficeUnitType;
  seat_capacity: number | null;
  cabins: number | null;
  meeting_rooms: number | null;
  fit_out: OfficeFitOut | null;
  /** null = not shown publicly. */
  asking_rent: number | null;
  asking_rent_basis: OfficeRentBasis | null;
  asking_deposit: number | null;
  /** True when units.area_sqft was typed and must not follow the drawn shape (Phase 4). */
  area_is_typed: boolean;
  updated_at: string;
};

// ── Staff-only (editors and above; never public) ───────────────────────────

export type OfficeLease = {
  id: string;
  unit_id: string;
  project_id: string;
  company_id: string;
  client_name: string;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  seats: number | null;
  start_date: string | null;
  end_date: string | null;
  lock_in_until: string | null;
  notice_period_days: number | null;
  notice_given_on: string | null;
  rent_amount: number | null;
  rent_basis: OfficeRentBasis | null;
  deposit_amount: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type OfficeLeaseDocument = {
  id: string;
  lease_id: string;
  project_id: string;
  company_id: string;
  display_name: string;
  file_path: string;
  created_at: string;
};

// ── A whole project's office model, as loaded for the viewer ───────────────

/**
 * Everything the viewer needs for one managed-office project, straight from
 * the database (no leases: those travel separately and only to staff).
 */
export type OfficeModel = {
  project: import('./db').Project;
  office: OfficeProject;
  blocks: import('./db').Block[];
  buildings: import('./db').Building[];
  officeBuildings: OfficeBuilding[];
  floors: import('./db').Floor[];
  units: import('./db').Unit[];
  shapes: import('./db').UnitShape[];
  officeUnits: OfficeUnit[];
  /** Floor side rows: per-floor height overrides and placeholder details. */
  officeFloors: OfficeFloor[];
  /** Building (block) side rows: placeholder details. */
  officeBlocks: OfficeBlock[];
};
