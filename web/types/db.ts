/**
 * Types for the v2.1 `public` schema.
 *
 * Hand-authored to mirror supabase/migrations/20260903000001_v2_foundation.sql.
 * Deliberately compact: Row shapes are exact, Insert/Update are permissive,
 * because the value here is catching column typos, not modelling every default.
 */

import type {
  OfficeBlock, OfficeBuilding, OfficeFitOut, OfficeFloor, OfficeLease, OfficeLeaseDocument,
  OfficeProject, OfficeRentBasis, OfficeStatus, OfficeUnit, OfficeUnitType,
} from './office';

export type Json = string | number | boolean | null | { [k: string]: Json | undefined } | Json[];

export type UnitStatus   = 'available' | 'negotiation' | 'booked' | 'sold' | 'blocked';
export type ProjectKind  = 'plotted' | 'apartment' | 'villa' | 'mixed' | 'managed_office';
export type BuildingKind = 'tower' | 'villa' | 'clubhouse' | 'amenity';
export type FloorKind    = 'residential' | 'amenity' | 'parking' | 'refuge' | 'office';
export type ChargeKind   = 'flat' | 'per_sqft' | 'percentage';
export type ChargeBasis  = 'base' | 'base_plus_charges';
export type ProjectRole  = 'viewer' | 'editor' | 'admin';
export type EnquiryKind  = 'callback' | 'site_visit' | 'unit_enquiry';
export type TimeSlot     = 'morning' | 'afternoon' | 'evening';
export type Facing =
  | 'North' | 'South' | 'East' | 'West'
  | 'North-East' | 'North-West' | 'South-East' | 'South-West';

export const UNIT_STATUSES: UnitStatus[] = ['available', 'negotiation', 'booked', 'sold', 'blocked'];

export const BUILDING_KINDS: BuildingKind[] = ['tower', 'villa', 'clubhouse', 'amenity'];

export const BUILDING_KIND_LABEL: Record<BuildingKind, string> = {
  tower: 'Tower', villa: 'Villa', clubhouse: 'Clubhouse', amenity: 'Amenity',
};

export const FLOOR_KINDS: FloorKind[] = ['residential', 'amenity', 'parking', 'refuge'];

/**
 * What a floor is FOR. Basement and ground are LEVELS, not kinds — level 0 is
 * labelled G and a negative level is a basement — so a basement car park is
 * level -1, kind `parking`.
 */
export const FLOOR_KIND_LABEL: Record<FloorKind, string> = {
  residential: 'Residential',
  amenity: 'Amenity',
  parking: 'Parking',
  refuge: 'Refuge',
  // Managed-office floors only. Deliberately absent from FLOOR_KINDS, the
  // residential dropdown list.
  office: 'Office',
};

export const FACINGS: Facing[] = [
  'North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West',
];

/** Locked palette. Do not alter — these five are product-wide constants. */
export const STATUS_COLOR: Record<UnitStatus, string> = {
  available: '#22c55e',
  booked: '#ef4444',
  sold: '#7f1d1d',
  blocked: '#9ca3af',
  negotiation: '#f59e0b',
};

export const STATUS_LABEL: Record<UnitStatus, string> = {
  available: 'Available',
  negotiation: 'In negotiation',
  booked: 'Booked',
  sold: 'Sold',
  blocked: 'Blocked',
};

/** [[x, y], ...] in image pixels, origin TOP-LEFT, y increasing DOWNWARD. */
export type Polygon = [number, number][];

/** The lat/lng box a site plan's pixel space maps onto. */
export type GeoBounds = { west: number; east: number; south: number; north: number }

export type Company = {
  id: string; slug: string; name: string;
  legal_name: string | null; tagline: string | null;
  logo_url: string | null; logo_white_url: string | null; sublogo_url: string | null;
  locality: string | null; area: string | null; region: string | null;
  region_code: string | null; postal_code: string | null;
  keywords: string[] | null;
  created_at: string; updated_at: string;
}

export type Project = {
  id: string; company_id: string; slug: string; name: string;
  kind: ProjectKind; description: string | null;
  latitude: number | null; longitude: number | null;
  identifier_pattern: string;
  base_rate_per_sqft: number | null;
  floor_rise_per_sqft: number;
  floor_rise_from_level: number;
  rera_number: string | null;
  thumbnail_url: string | null; hero_image_url: string | null; brochure_url: string | null;
  tile_images: Json | null;
  site_plan_image_url: string | null;
  site_plan_width: number | null; site_plan_height: number | null;
  map_overlay_image_url: string | null;
  geo_bounds: GeoBounds | null;
  is_published: boolean; map_view_enabled: boolean;
  created_at: string; updated_at: string;
}

/**
 * A physical group of towers — "North Block". Not a phase.
 *
 * Blocks and phases are different facts and a unit carries both: a flat can be
 * in Phase 2, North Block. A block is where a building STANDS; a phase is when
 * it is SOLD.
 */
export type Block = {
  id: string; project_id: string; company_id: string;
  name: string; display_order: number;
  created_at: string; updated_at: string;
}

/**
 * A launch / sales window — "Phase 2". See Block for why both exist.
 *
 * Both foreign keys into it (`units.phase_id`, `buildings.phase_id`) are
 * ON DELETE SET NULL: deleting a phase never deletes inventory, it only
 * un-assigns it.
 */
export type Phase = {
  id: string; project_id: string; company_id: string;
  name: string; display_order: number;
  created_at: string; updated_at: string;
}

export type Building = {
  id: string; project_id: string; company_id: string;
  block_id: string | null; phase_id: string | null;
  name: string; kind: BuildingKind;
  /**
   * Handover, stored as the FIRST of the month: possession is quoted and sold
   * by the month ("Dec 2027"), never by the day, and towers in one project
   * hand over at different times. Null until the developer commits to one.
   */
  possession_date: string | null;
  /**
   * Outline in SITE-PLAN pixels. Together with floor_height_m and the floor
   * count this is the entire input to the generated massing — a customer never
   * uploads a render.
   */
  footprint: Polygon | null;
  floor_height_m: number;
  is_sellable: boolean;
  display_order: number;
  created_at: string; updated_at: string;
}

export type Floor = {
  id: string; building_id: string; project_id: string; company_id: string;
  level: number; label: string; kind: FloorKind;
  outline: Polygon | null;
  plan_image_url: string | null;
  plan_width: number | null; plan_height: number | null;
  created_at: string; updated_at: string;
}

export type Unit = {
  id: string; project_id: string; company_id: string;
  building_id: string | null; floor_id: string | null;
  /** Launch window. Null = not assigned yet. ON DELETE SET NULL. */
  phase_id: string | null;
  number: string;
  /** Composed by a trigger from the project's identifier_pattern. Never typed in. */
  identifier: string;
  type_label: string | null;
  status: UnitStatus;
  status_changed_at: string; status_changed_by: string | null;
  /** THE pricing area: super built-up for a flat, plot area for a plot. */
  area_sqft: number;
  carpet_area_sqft: number | null;
  built_up_area_sqft: number | null;
  bedrooms: number | null;
  facing: Facing | null;
  rate_override: number | null;
  total_price: number;
  interior_plan_url: string | null;
  tour_360_url: string | null;
  width_ft: number | null; depth_ft: number | null;
  site_dimension: Json | null;
  survey_number: string | null;
  boundaries_description: string | null;
  created_at: string; updated_at: string;
}

/**
 * A polygon belongs to the (unit, surface) PAIR, not to the unit — that is what
 * lets one unit span two floors. floor_id null means it is drawn on the project
 * site plan, which is the plotted case.
 */
export type UnitShape = {
  id: string; unit_id: string; floor_id: string | null; company_id: string;
  polygon: Polygon; is_primary: boolean;
  created_at: string; updated_at: string;
}

export type ChargeTemplate = {
  id: string; project_id: string; company_id: string;
  label: string; kind: ChargeKind; value: number; basis: ChargeBasis;
  display_order: number; created_at: string; updated_at: string;
}

export type ChargeOverride = {
  id: string; unit_id: string; template_id: string | null; company_id: string;
  label: string | null; kind: ChargeKind | null; value: number | null;
  basis: ChargeBasis | null; is_removed: boolean; display_order: number | null;
  created_at: string; updated_at: string;
}

export type Member = {
  id: string; company_id: string | null; email: string; full_name: string | null;
  is_owner: boolean; is_active: boolean;
  /**
   * The super admin issued a temporary password. The admin shell blocks every
   * page until it is replaced. This is the ONLY login-time flag — there is no
   * OTP step and no email is sent by the app.
   */
  must_change_password: boolean;
  created_at: string; updated_at: string;
}

export type ProjectMember = {
  project_id: string; member_id: string; role: ProjectRole;
  granted_by: string | null; created_at: string;
}

/**
 * active → (past expires_at) → suspended → (past suspend_grace_days) →
 * deleted (soft) → (30 days) → purged by /api/cron/lifecycle.
 * Suspended and deleted both dark the public site.
 */
export type SubscriptionStatus = 'active' | 'suspended' | 'deleted';
export type ProjectLimitMode   = 'total' | 'per_type';
export type ContractPeriod     = 'monthly' | 'annual' | 'one_time';

export const SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ['active', 'suspended', 'deleted'];
export const CONTRACT_PERIODS: ContractPeriod[] = ['monthly', 'annual', 'one_time'];

/**
 * One row per company, and the whole commercial relationship. There is no plan
 * catalogue: every limit and every amount is negotiated per company.
 *
 * Own-company READABLE (the terms are not secret from whoever pays them) and
 * staff-WRITABLE only, so a company can never raise its own cap or un-suspend
 * itself. Limits are enforced in database triggers, not just in the UI.
 */
export type CompanySubscription = {
  company_id: string;
  status: SubscriptionStatus;
  /** 'total' reads max_projects; 'per_type' reads max_projects_by_kind. */
  project_limit_mode: ProjectLimitMode;
  /** null = unlimited. Only consulted when project_limit_mode = 'total'. */
  max_projects: number | null;
  /** Only consulted when mode = 'per_type'. A MISSING kind means zero allowed. */
  max_projects_by_kind: Partial<Record<ProjectKind, number>>;
  /** null = unlimited. Counts ACTIVE members. */
  max_members: number | null;
  /** Contract end. The cron suspends the company once this passes. */
  expires_at: string | null;
  /** Days a suspended company waits before the cron soft-deletes it. */
  suspend_grace_days: number;
  suspended_at: string | null;
  /** Soft delete. Recoverable until the purge, 30 days later. */
  deleted_at: string | null;
  contract_amount: number | null;
  contract_period: ContractPeriod | null;
  per_project_amount: number | null;
  currency: string;
  notes: string | null;
  /** Invoicing data, kept deliberately: a GSTIN is required on a compliant
   *  B2B tax invoice in India. Not managed by the super-admin screens. */
  billing_email: string | null; gstin: string | null;
  updated_at: string;
}

export type Enquiry = {
  id: string; company_id: string; project_id: string | null; unit_id: string | null;
  kind: EnquiryKind; name: string; phone: string; job_title: string | null;
  preferred_date: string | null; preferred_dates: Json | null;
  preferred_time_slot: TimeSlot | null; note: string | null; created_at: string;
}

export type Landmark = {
  id: string; company_id: string; name: string;
  latitude: number; longitude: number;
  icon: string | null; custom_icon_url: string | null; image_url: string | null;
  created_at: string;
}

export type UnitImage = {
  id: string; unit_id: string; company_id: string;
  image_url: string; display_order: number; created_at: string;
}

export type UnitDocument = {
  id: string; unit_id: string; company_id: string;
  display_name: string; file_url: string; created_at: string;
}

export type ProjectDocument = {
  id: string; project_id: string; company_id: string;
  category: string | null; kind: string | null; title: string; meta: string | null;
  file_url: string; display_order: number; created_at: string;
}

/** Abuse-guard ledger. Service role only — RLS is on with no policies. */
export type SubmissionEvent = {
  id: string; kind: string; ip_hash: string | null;
  device_id: string | null; phone: string | null; created_at: string;
};

export type ActivityLog = {
  id: string; company_id: string | null; actor_id: string | null;
  actor_email: string | null; is_staff: boolean;
  entity_type: string; entity_id: string | null; action: string;
  before: Json | null; after: Json | null; created_at: string;
};

export type SaasLeadStatus = 'new' | 'contacted' | 'won' | 'lost' | 'converted';
export const SAAS_LEAD_STATUSES: SaasLeadStatus[] =
  ['new', 'contacted', 'won', 'lost', 'converted'];

/** Our own prospects from the marketing site — not a tenant's buyers. */
export type SaasLead = {
  id: string; name: string; company_name: string | null;
  /** Optional on the marketing form, but required to provision an owner when
   *  the lead converts to a company — so Convert can prefill it. */
  email: string | null;
  phone: string;
  city: string | null; status: SaasLeadStatus; notes: string | null;
  /** Set when the lead became a tenant. Converted leads are kept, never deleted. */
  converted_company_id: string | null;
  created_at: string;
};

type Tbl<R> = { Row: R; Insert: Partial<R>; Update: Partial<R>; Relationships: [] };

export type Database = {
  __InternalSupabase: { PostgrestVersion: '14.5' };
  public: {
    Tables: {
      companies: Tbl<Company>;
      company_subscriptions: Tbl<CompanySubscription>;
      members: Tbl<Member>;
      projects: Tbl<Project>;
      blocks: Tbl<Block>;
      phases: Tbl<Phase>;
      buildings: Tbl<Building>;
      floors: Tbl<Floor>;
      units: Tbl<Unit>;
      unit_shapes: Tbl<UnitShape>;
      charge_templates: Tbl<ChargeTemplate>;
      charge_overrides: Tbl<ChargeOverride>;
      project_members: Tbl<ProjectMember>;
      enquiries: Tbl<Enquiry>;
      landmarks: Tbl<Landmark>;
      project_documents: Tbl<ProjectDocument>;
      unit_images: Tbl<UnitImage>;
      unit_documents: Tbl<UnitDocument>;
      submission_events: Tbl<SubmissionEvent>;
      activity_log: Tbl<ActivityLog>;
      saas_leads: Tbl<SaasLead>;
      office_projects: Tbl<OfficeProject>;
      office_blocks: Tbl<OfficeBlock>;
      office_buildings: Tbl<OfficeBuilding>;
      office_floors: Tbl<OfficeFloor>;
      office_units: Tbl<OfficeUnit>;
      office_leases: Tbl<OfficeLease>;
      office_lease_documents: Tbl<OfficeLeaseDocument>;
    };
    Views: { [_ in never]: never };
    Functions: {
      office_create_project: {
        Args: {
          p_company_id: string; p_name: string; p_slug: string;
          p_description?: string | null; p_rera_number?: string | null;
          p_latitude?: number | null; p_longitude?: number | null;
        };
        Returns: string;
      };
      office_set_grid: { Args: { p_project: string; p_width_m: number; p_height_m: number }; Returns: undefined };
      office_set_scale: { Args: { p_project: string; p_m_per_px: number }; Returns: undefined };
      office_replace_site_image: {
        Args: { p_project: string; p_url: string; p_width: number; p_height: number };
        Returns: undefined;
      };
      office_import_site_image: {
        Args: {
          p_project: string; p_url: string; p_width: number; p_height: number;
          p_m_per_px: number; p_dx: number; p_dy: number;
        };
        Returns: undefined;
      };
      office_move_all: { Args: { p_project: string; p_dx: number; p_dy: number }; Returns: undefined };
      office_create_tower: {
        Args: {
          p_project: string; p_block: string | null; p_name: string; p_kind: BuildingKind; p_footprint: Polygon;
          p_floor_height_m: number; p_basements: number; p_above: number;
        };
        Returns: string;
      };
      office_update_tower: {
        Args: {
          p_building: string; p_name: string; p_block: string | null; p_kind: BuildingKind;
          p_footprint: Polygon; p_floor_height_m: number;
        };
        Returns: undefined;
      };
      office_set_floor_count: { Args: { p_building: string; p_basements: number; p_above: number }; Returns: undefined };
      office_delete_tower: { Args: { p_building: string }; Returns: undefined };
      office_apply_floor_range: {
        Args: {
          p_building: string; p_from: number; p_to: number; p_outline: Polygon | null; p_clear_outline: boolean;
          p_height: number | null; p_clear_height: boolean;
        };
        Returns: number;
      };
      office_create_units: {
        Args: { p_floor: string; p_units: { nn: string; polygon: Polygon; unit_type: string; seat_capacity: number | null }[] };
        Returns: string[];
      };
      office_update_unit_shape: { Args: { p_unit: string; p_polygon: Polygon }; Returns: undefined };
      office_rename_unit: { Args: { p_unit: string; p_nn: string }; Returns: undefined };
      office_delete_unit: { Args: { p_unit: string }; Returns: undefined };
      office_set_tower_code: { Args: { p_building: string; p_code: string }; Returns: undefined };
      office_set_floor_plan: {
        Args: { p_floor: string; p_url: string | null; p_width: number | null; p_height: number | null };
        Returns: undefined;
      };
    };
    Enums: {
      unit_status: UnitStatus; project_kind: ProjectKind; building_kind: BuildingKind;
      floor_kind: FloorKind; charge_kind: ChargeKind; charge_basis: ChargeBasis;
      project_role: ProjectRole; enquiry_kind: EnquiryKind; time_slot: TimeSlot;
      unit_facing: Facing;
      office_status: OfficeStatus; office_unit_type: OfficeUnitType;
      office_rent_basis: OfficeRentBasis; office_fit_out: OfficeFitOut;
    };
    CompositeTypes: { [_ in never]: never };
  };
}
