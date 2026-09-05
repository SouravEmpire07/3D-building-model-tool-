/**
 * Types for the v2.1 `public` schema.
 *
 * Hand-authored to mirror supabase/migrations/20260903000001_v2_foundation.sql.
 * Deliberately compact: Row shapes are exact, Insert/Update are permissive,
 * because the value here is catching column typos, not modelling every default.
 */

export type Json = string | number | boolean | null | { [k: string]: Json | undefined } | Json[];

export type UnitStatus   = 'available' | 'negotiation' | 'booked' | 'sold' | 'blocked';
export type ProjectKind  = 'plotted' | 'apartment' | 'villa' | 'mixed';
export type BuildingKind = 'tower' | 'villa' | 'clubhouse' | 'amenity';
export type FloorKind    = 'residential' | 'amenity' | 'parking' | 'refuge';
export type ChargeKind   = 'flat' | 'per_sqft' | 'percentage';
export type ChargeBasis  = 'base' | 'base_plus_charges';
export type ProjectRole  = 'viewer' | 'editor' | 'admin';
export type EnquiryKind  = 'callback' | 'site_visit' | 'unit_enquiry';
export type TimeSlot     = 'morning' | 'afternoon' | 'evening';
export type Facing =
  | 'North' | 'South' | 'East' | 'West'
  | 'North-East' | 'North-West' | 'South-East' | 'South-West';

export const UNIT_STATUSES: UnitStatus[] = ['available', 'negotiation', 'booked', 'sold', 'blocked'];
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

export type Block = {
  id: string; project_id: string; company_id: string;
  name: string; display_order: number;
  created_at: string; updated_at: string;
}

export type Building = {
  id: string; project_id: string; company_id: string; block_id: string | null;
  name: string; kind: BuildingKind;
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
  is_owner: boolean; is_active: boolean; otp_bypass: boolean;
  created_at: string; updated_at: string;
}

export type ProjectMember = {
  project_id: string; member_id: string; role: ProjectRole;
  granted_by: string | null; created_at: string;
}

export type Plan = {
  code: string; label: string; max_projects: number | null;
  features: Json; display_order: number; created_at: string;
}

export type CompanySubscription = {
  company_id: string; plan_code: string; status: string;
  trial_ends_at: string | null; current_period_end: string | null;
  billing_email: string | null; gstin: string | null;
  feature_overrides: Json; notes: string | null;
  suspended_at: string | null; deletion_due_at: string | null;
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

/** Our own prospects from the marketing site — not a tenant's buyers. */
export type SaasLead = {
  id: string; name: string; company_name: string | null; phone: string;
  city: string | null; status: string; notes: string | null; created_at: string;
};

type Tbl<R> = { Row: R; Insert: Partial<R>; Update: Partial<R>; Relationships: [] };

export type Database = {
  __InternalSupabase: { PostgrestVersion: '14.5' };
  public: {
    Tables: {
      companies: Tbl<Company>;
      plans: Tbl<Plan>;
      company_subscriptions: Tbl<CompanySubscription>;
      members: Tbl<Member>;
      projects: Tbl<Project>;
      blocks: Tbl<Block>;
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
      submission_events: Tbl<SubmissionEvent>;
      activity_log: Tbl<ActivityLog>;
      saas_leads: Tbl<SaasLead>;
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: {
      unit_status: UnitStatus; project_kind: ProjectKind; building_kind: BuildingKind;
      floor_kind: FloorKind; charge_kind: ChargeKind; charge_basis: ChargeBasis;
      project_role: ProjectRole; enquiry_kind: EnquiryKind; time_slot: TimeSlot;
      unit_facing: Facing;
    };
    CompositeTypes: { [_ in never]: never };
  };
}
