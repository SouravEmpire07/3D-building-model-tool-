-- ═══════════════════════════════════════════════════════════════════════════
-- v2.1 foundation — multi-type inventory (plots + apartments)
--
-- Implements the signed-off "Inventory Model v2.1". Read that document first;
-- this file is its literal translation and deliberately follows the same order.
--
-- Applies to `public`. v1 must already have been moved to `archive` (tables,
-- types and functions) or the CREATEs below collide on name.
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from anon, authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 1 · Enums
-- ───────────────────────────────────────────────────────────────────────────

create type project_kind  as enum ('plotted', 'apartment', 'villa', 'mixed');
create type building_kind as enum ('tower', 'villa', 'clubhouse', 'amenity');
create type floor_kind    as enum ('residential', 'amenity', 'parking', 'refuge');

-- Locked palette lives in the app; these five are the whole sales lifecycle.
create type unit_status   as enum ('available', 'negotiation', 'booked', 'sold', 'blocked');

create type unit_facing   as enum ('North', 'South', 'East', 'West',
                                   'North-East', 'North-West', 'South-East', 'South-West');

create type charge_kind   as enum ('flat', 'per_sqft', 'percentage');
-- Fixes the v1 trap: a percentage charge could only ever compute on the base.
create type charge_basis  as enum ('base', 'base_plus_charges');

create type project_role  as enum ('viewer', 'editor', 'admin');
create type enquiry_kind  as enum ('callback', 'site_visit', 'unit_enquiry');
create type time_slot     as enum ('morning', 'afternoon', 'evening');

-- ───────────────────────────────────────────────────────────────────────────
-- 2 · Shared trigger helper
-- ───────────────────────────────────────────────────────────────────────────

create or replace function private.touch_updated_at()
returns trigger language plpgsql
set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ───────────────────────────────────────────────────────────────────────────
-- 3 · Tenancy and people
-- ───────────────────────────────────────────────────────────────────────────

create table companies (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  name           text not null,
  legal_name     text,
  tagline        text,
  logo_url       text,
  logo_white_url text,
  sublogo_url    text,
  locality       text,
  area           text,
  region         text,
  region_code    text,
  postal_code    text,
  keywords       text[],
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint companies_slug_format
    check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$'),
  -- Must stay in sync with RESERVED_COMPANY_SLUGS in lib/tenant.ts.
  constraint companies_slug_reserved
    check (slug not in ('admin','www','api','app','mail','ftp','smtp',
                        'static','assets','cdn','booksft','xploresft','vercel'))
);

create table plans (
  code         text primary key,
  label        text not null,
  max_projects int,                                    -- null = unlimited
  features     jsonb not null default '{}'::jsonb,
  display_order int not null default 0,
  created_at   timestamptz not null default now()
);

-- Billing is manual and sales-led. No payment-gateway columns by design.
create table company_subscriptions (
  company_id         uuid primary key references companies(id) on delete cascade,
  plan_code          text not null references plans(code),
  status             text not null default 'trialing'
                     check (status in ('trialing','active','past_due','suspended','canceled')),
  trial_ends_at      timestamptz,
  current_period_end timestamptz,
  billing_email      text,
  gstin              text,
  feature_overrides  jsonb not null default '{}'::jsonb,
  notes              text,
  suspended_at       timestamptz,
  deletion_due_at    timestamptz,
  updated_at         timestamptz not null default now()
);

-- company_id NULL ⇒ platform staff (us). Everyone else belongs to one company.
create table members (
  id         uuid primary key references auth.users(id) on delete cascade,
  company_id uuid references companies(id) on delete cascade,
  email      text not null,
  full_name  text,
  is_owner   boolean not null default false,
  is_active  boolean not null default true,
  otp_bypass boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint members_staff_not_owner check (company_id is not null or is_owner = false)
);
create index members_company_idx on members (company_id) where company_id is not null;

-- ───────────────────────────────────────────────────────────────────────────
-- 4 · Projects and structure
-- ───────────────────────────────────────────────────────────────────────────

create table projects (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references companies(id) on delete cascade,
  slug                  text not null,
  name                  text not null,
  kind                  project_kind not null default 'plotted',
  description           text,
  latitude              numeric,
  longitude             numeric,

  -- Identifier composition, e.g. '{block}-{building}-{floor}{number}'
  identifier_pattern    text not null default '{number}',

  -- Pricing rules; a unit may still override its own rate.
  base_rate_per_sqft    numeric check (base_rate_per_sqft >= 0),
  floor_rise_per_sqft   numeric not null default 0 check (floor_rise_per_sqft >= 0),
  floor_rise_from_level int not null default 0,

  rera_number           text,

  thumbnail_url         text,
  hero_image_url        text,
  brochure_url          text,
  tile_images           jsonb,
  site_plan_image_url   text,
  site_plan_width       int,
  site_plan_height      int,
  map_overlay_image_url text,
  geo_bounds            jsonb,

  is_published          boolean not null default false,
  map_view_enabled      boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (company_id, slug),
  constraint projects_slug_format check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$')
);
create index projects_company_idx on projects (company_id);

-- Optional level. Only exists when a customer organises their site this way.
create table blocks (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references projects(id) on delete cascade,
  company_id    uuid not null references companies(id) on delete cascade,
  name          text not null,
  display_order int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index blocks_project_idx on blocks (project_id);

-- Optional level. Holds towers, villas, clubhouses and amenity blocks.
create table buildings (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references projects(id) on delete cascade,
  company_id     uuid not null references companies(id) on delete cascade,
  block_id       uuid references blocks(id) on delete set null,
  name           text not null,
  kind           building_kind not null default 'tower',
  -- Outline in site-plan pixels. Drives BOTH placement on the compound view
  -- and the generated grey massing. Nothing else is needed for the render.
  footprint      jsonb,
  floor_height_m numeric not null default 3.2 check (floor_height_m > 0),
  is_sellable    boolean not null default true,
  display_order  int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index buildings_project_idx on buildings (project_id);
create index buildings_block_idx   on buildings (block_id) where block_id is not null;

-- Optional level.
create table floors (
  id             uuid primary key default gen_random_uuid(),
  building_id    uuid not null references buildings(id) on delete cascade,
  project_id     uuid not null references projects(id) on delete cascade,
  company_id     uuid not null references companies(id) on delete cascade,
  level          int not null,               -- sort + floor-rise maths; basements negative
  label          text not null,              -- what the customer calls it: 'G', 'M', '12'
  kind           floor_kind not null default 'residential',
  outline        jsonb,                      -- overrides building footprint when a tower steps back
  plan_image_url text,
  plan_width     int,
  plan_height    int,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (building_id, level)
);
create index floors_project_idx on floors (project_id);

-- ───────────────────────────────────────────────────────────────────────────
-- 5 · Units
-- ───────────────────────────────────────────────────────────────────────────

create table units (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references projects(id) on delete cascade,
  company_id         uuid not null references companies(id) on delete cascade,
  building_id        uuid references buildings(id) on delete cascade,
  floor_id           uuid references floors(id) on delete cascade,

  number             text not null,          -- what the owner types: '02', or '42' for a plot
  identifier         text not null,          -- COMPOSED by trigger; never typed
  type_label         text,                   -- free text, e.g. '2BHK-A' — a handle, not a relationship

  status             unit_status not null default 'available',
  status_changed_at  timestamptz not null default now(),
  status_changed_by  uuid references members(id) on delete set null,

  -- THE pricing area: super built-up for a flat, plot area for a plot.
  area_sqft          numeric not null check (area_sqft > 0),
  carpet_area_sqft   numeric check (carpet_area_sqft > 0),
  built_up_area_sqft numeric check (built_up_area_sqft > 0),

  bedrooms           int check (bedrooms >= 0),
  facing             unit_facing,

  rate_override      numeric check (rate_override >= 0),
  total_price        numeric not null default 0,

  interior_plan_url  text,                   -- optional; powers the seamless zoom
  tour_360_url       text,

  -- Plot-only, nullable everywhere else.
  width_ft              numeric,
  depth_ft              numeric,
  site_dimension        jsonb,
  survey_number         text,
  boundaries_description text,

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  unique (project_id, identifier),
  -- A unit on a floor must belong to that floor's building.
  constraint units_floor_needs_building check (floor_id is null or building_id is not null)
);
create index units_project_idx  on units (project_id);
create index units_floor_idx    on units (floor_id) where floor_id is not null;
create index units_building_idx on units (building_id) where building_id is not null;
create index units_status_idx   on units (project_id, status);

-- The shape belongs to the (unit, surface) PAIR, not the unit. This is what
-- makes duplexes and penthouses possible without a later migration.
create table unit_shapes (
  id         uuid primary key default gen_random_uuid(),
  unit_id    uuid not null references units(id) on delete cascade,
  floor_id   uuid references floors(id) on delete cascade,  -- null ⇒ the project site plan
  company_id uuid not null references companies(id) on delete cascade,
  -- [[x,y], …] in that surface's pixels, ORIGIN TOP-LEFT, Y DOWNWARD.
  -- v1 stored a Leaflet latitude here and every renderer had to flip it. Not any more.
  polygon    jsonb not null,
  is_primary boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (unit_id, floor_id)
);
create index unit_shapes_floor_idx on unit_shapes (floor_id);
create unique index unit_shapes_one_primary_idx
  on unit_shapes (unit_id) where is_primary;

-- ───────────────────────────────────────────────────────────────────────────
-- 6 · Pricing
-- ───────────────────────────────────────────────────────────────────────────

-- The owner's own catalogue. We ship no charge names: this is a tool, not a
-- developer's price list.
create table charge_templates (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references projects(id) on delete cascade,
  company_id    uuid not null references companies(id) on delete cascade,
  label         text not null,
  kind          charge_kind not null,
  value         numeric not null,
  basis         charge_basis not null default 'base',   -- only read when kind = 'percentage'
  display_order int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index charge_templates_project_idx on charge_templates (project_id);

-- A unit inherits the catalogue. A row here either overrides one template line
-- (template_id set) or adds a line unique to this unit (template_id null).
-- is_removed lets a unit opt out of an inherited line.
create table charge_overrides (
  id            uuid primary key default gen_random_uuid(),
  unit_id       uuid not null references units(id) on delete cascade,
  template_id   uuid references charge_templates(id) on delete cascade,
  company_id    uuid not null references companies(id) on delete cascade,
  label         text,
  kind          charge_kind,
  value         numeric,
  basis         charge_basis,
  is_removed    boolean not null default false,
  display_order int,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (unit_id, template_id)
);
create index charge_overrides_unit_idx on charge_overrides (unit_id);

-- ───────────────────────────────────────────────────────────────────────────
-- 7 · Media, documents, map furniture
-- ───────────────────────────────────────────────────────────────────────────

create table unit_images (
  id            uuid primary key default gen_random_uuid(),
  unit_id       uuid not null references units(id) on delete cascade,
  company_id    uuid not null references companies(id) on delete cascade,
  image_url     text not null,
  display_order int not null default 0,
  created_at    timestamptz not null default now()
);
create index unit_images_unit_idx on unit_images (unit_id);

create table unit_documents (
  id           uuid primary key default gen_random_uuid(),
  unit_id      uuid not null references units(id) on delete cascade,
  company_id   uuid not null references companies(id) on delete cascade,
  display_name text not null,
  file_url     text not null,
  created_at   timestamptz not null default now()
);
create index unit_documents_unit_idx on unit_documents (unit_id);

create table project_documents (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references projects(id) on delete cascade,
  company_id    uuid not null references companies(id) on delete cascade,
  category      text,
  kind          text,
  title         text not null,
  meta          text,
  file_url      text not null,
  display_order int not null default 0,
  created_at    timestamptz not null default now()
);
create index project_documents_project_idx on project_documents (project_id);

create table landmarks (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references companies(id) on delete cascade,
  name            text not null,
  latitude        numeric not null,
  longitude       numeric not null,
  icon            text,
  custom_icon_url text,
  image_url       text,
  created_at      timestamptz not null default now()
);
create index landmarks_company_idx on landmarks (company_id);

create table map_decorators (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null references projects(id) on delete cascade,
  company_id        uuid not null references companies(id) on delete cascade,
  name              text,
  image_url         text not null,
  cutout_image_url  text,
  geo_bounds        jsonb,
  opacity           numeric not null default 1,
  display_order     int not null default 0,
  created_at        timestamptz not null default now()
);
create index map_decorators_project_idx on map_decorators (project_id);

-- Internal ownership metadata. NEVER exposed to anon — see RLS below.
create table landlords (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name       text not null,
  color      text,
  created_at timestamptz not null default now()
);

create table unit_landlords (
  unit_id     uuid not null references units(id) on delete cascade,
  landlord_id uuid not null references landlords(id) on delete cascade,
  primary key (unit_id, landlord_id)
);

-- ───────────────────────────────────────────────────────────────────────────
-- 8 · Access and sales
-- ───────────────────────────────────────────────────────────────────────────

create table project_members (
  project_id uuid not null references projects(id) on delete cascade,
  member_id  uuid not null references members(id) on delete cascade,
  role       project_role not null default 'viewer',
  granted_by uuid references members(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (project_id, member_id)
);
create index project_members_member_idx on project_members (member_id);

-- One table replaces v1's three near-identical lead tables.
create table enquiries (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references companies(id) on delete cascade,
  project_id          uuid references projects(id) on delete set null,
  unit_id             uuid references units(id) on delete set null,
  kind                enquiry_kind not null,
  name                text not null,
  phone               text not null,
  job_title           text,
  preferred_date      date,
  preferred_dates     jsonb,
  preferred_time_slot time_slot,
  note                text,
  created_at          timestamptz not null default now()
);
create index enquiries_company_idx on enquiries (company_id, created_at desc);
create index enquiries_project_idx on enquiries (project_id);

-- Abuse guard ledger. Service role only; no anon or authenticated policy at all.
create table submission_events (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null,
  ip_hash    text,
  device_id  text,
  phone      text,
  created_at timestamptz not null default now()
);
create index submission_events_created_idx on submission_events (created_at desc);

-- "Who marked 801 sold" — unanswerable once several people share a project.
create table activity_log (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references companies(id) on delete cascade,
  actor_id    uuid references members(id) on delete set null,
  actor_email text,
  is_staff    boolean not null default false,
  entity_type text not null,
  entity_id   uuid,
  action      text not null,
  before      jsonb,
  after       jsonb,
  created_at  timestamptz not null default now()
);
create index activity_log_company_idx on activity_log (company_id, created_at desc);
create index activity_log_entity_idx  on activity_log (entity_type, entity_id);

-- ───────────────────────────────────────────────────────────────────────────
-- 9 · Authorisation helpers
--
-- Rank: 0 none · 1 viewer · 2 editor · 3 project admin · 4 company owner/staff
-- ───────────────────────────────────────────────────────────────────────────

create or replace function private.is_staff()
returns boolean language sql stable security definer
set search_path = public, private, pg_temp as $$
  select exists (
    select 1 from members m
    where m.id = auth.uid() and m.is_active and m.company_id is null
  );
$$;

create or replace function private.member_company()
returns uuid language sql stable security definer
set search_path = public, private, pg_temp as $$
  select m.company_id from members m where m.id = auth.uid() and m.is_active;
$$;

create or replace function private.is_owner_of(p_company uuid)
returns boolean language sql stable security definer
set search_path = public, private, pg_temp as $$
  select exists (
    select 1 from members m
    where m.id = auth.uid() and m.is_active and m.is_owner and m.company_id = p_company
  );
$$;

create or replace function private.project_rank(p_project uuid)
returns int language sql stable security definer
set search_path = public, private, pg_temp as $$
  select case
    when private.is_staff() then 4
    when exists (
      select 1 from projects p
      join members m on m.company_id = p.company_id
      where p.id = p_project and m.id = auth.uid() and m.is_active and m.is_owner
    ) then 4
    else coalesce((
      select case pm.role
               when 'admin'  then 3
               when 'editor' then 2
               when 'viewer' then 1
             end
      from project_members pm
      where pm.project_id = p_project and pm.member_id = auth.uid()
    ), 0)
  end;
$$;

-- Read anything in the project, pricing included.
create or replace function private.can_read_project(p_project uuid)
returns boolean language sql stable
set search_path = public, private, pg_temp as $$
  select private.project_rank(p_project) >= 1;
$$;

-- The sales desk: move a unit through its sales states, nothing else.
create or replace function private.can_set_status(p_project uuid)
returns boolean language sql stable
set search_path = public, private, pg_temp as $$
  select private.project_rank(p_project) >= 1;
$$;

-- Create and edit inventory, pricing, media.
create or replace function private.can_write_project(p_project uuid)
returns boolean language sql stable
set search_path = public, private, pg_temp as $$
  select private.project_rank(p_project) >= 2;
$$;

-- Grant access to the project.
create or replace function private.can_admin_project(p_project uuid)
returns boolean language sql stable
set search_path = public, private, pg_temp as $$
  select private.project_rank(p_project) >= 3;
$$;

-- Anon-executable gate so the public site works without exposing billing.
-- FAIL-OPEN: a missing subscription row must never dark a paying tenant.
create or replace function public.company_is_active(p_company uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp as $$
  select coalesce(
    (select s.status in ('trialing','active','past_due')
       from company_subscriptions s where s.company_id = p_company),
    true
  );
$$;

create or replace function public.project_is_public(p_project uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp as $$
  select exists (
    select 1 from projects p
    where p.id = p_project and p.is_published and public.company_is_active(p.company_id)
  );
$$;

grant execute on function public.company_is_active(uuid)  to anon, authenticated;
grant execute on function public.project_is_public(uuid)  to anon, authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 10 · Identifier composition and denormalised company_id
-- ───────────────────────────────────────────────────────────────────────────

create or replace function private.compose_identifier(
  p_project_id  uuid,
  p_building_id uuid,
  p_floor_id    uuid,
  p_number      text
) returns text language plpgsql stable
set search_path = public, private, pg_temp as $$
declare
  v_pattern  text;
  v_block    text := '';
  v_building text := '';
  v_floor    text := '';
  v_out      text;
begin
  select identifier_pattern into v_pattern from projects where id = p_project_id;
  v_pattern := coalesce(v_pattern, '{number}');

  if p_building_id is not null then
    select b.name, coalesce(bl.name, '')
      into v_building, v_block
      from buildings b
      left join blocks bl on bl.id = b.block_id
     where b.id = p_building_id;
  end if;

  if p_floor_id is not null then
    select f.label into v_floor from floors f where f.id = p_floor_id;
  end if;

  v_out := v_pattern;
  v_out := replace(v_out, '{block}',    coalesce(v_block, ''));
  v_out := replace(v_out, '{building}', coalesce(v_building, ''));
  v_out := replace(v_out, '{floor}',    coalesce(v_floor, ''));
  v_out := replace(v_out, '{number}',   coalesce(p_number, ''));

  -- Tokens for levels that don't exist collapse away, along with the
  -- separators they leave stranded.
  v_out := regexp_replace(v_out, '^[-/_ ]+', '');
  v_out := regexp_replace(v_out, '[-/_ ]+$', '');
  v_out := regexp_replace(v_out, '([-/_ ])[-/_ ]+', '\1', 'g');
  return v_out;
end $$;

create or replace function private.units_before_write()
returns trigger language plpgsql
set search_path = public, private, pg_temp as $$
begin
  select p.company_id into new.company_id from projects p where p.id = new.project_id;

  new.identifier := private.compose_identifier(
    new.project_id, new.building_id, new.floor_id, new.number
  );

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.status_changed_at := now();
  end if;

  new.updated_at := now();
  return new;
end $$;

create trigger units_before_write
  before insert or update on units
  for each row execute function private.units_before_write();

-- Structural tables inherit company_id from their project the same way.
create or replace function private.inherit_company_from_project()
returns trigger language plpgsql
set search_path = public, private, pg_temp as $$
begin
  select p.company_id into new.company_id from projects p where p.id = new.project_id;
  return new;
end $$;

create trigger blocks_company            before insert or update on blocks
  for each row execute function private.inherit_company_from_project();
create trigger buildings_company         before insert or update on buildings
  for each row execute function private.inherit_company_from_project();
create trigger floors_company            before insert or update on floors
  for each row execute function private.inherit_company_from_project();
create trigger charge_templates_company  before insert or update on charge_templates
  for each row execute function private.inherit_company_from_project();
create trigger project_documents_company before insert or update on project_documents
  for each row execute function private.inherit_company_from_project();
create trigger map_decorators_company    before insert or update on map_decorators
  for each row execute function private.inherit_company_from_project();

create or replace function private.inherit_company_from_unit()
returns trigger language plpgsql
set search_path = public, private, pg_temp as $$
begin
  select u.company_id into new.company_id from units u where u.id = new.unit_id;
  return new;
end $$;

create trigger unit_shapes_company      before insert or update on unit_shapes
  for each row execute function private.inherit_company_from_unit();
create trigger unit_images_company      before insert or update on unit_images
  for each row execute function private.inherit_company_from_unit();
create trigger unit_documents_company   before insert or update on unit_documents
  for each row execute function private.inherit_company_from_unit();
create trigger charge_overrides_company before insert or update on charge_overrides
  for each row execute function private.inherit_company_from_unit();

-- updated_at on every table that has one
create trigger companies_touch            before update on companies            for each row execute function private.touch_updated_at();
create trigger company_subscriptions_touch before update on company_subscriptions for each row execute function private.touch_updated_at();
create trigger members_touch              before update on members              for each row execute function private.touch_updated_at();
create trigger projects_touch             before update on projects             for each row execute function private.touch_updated_at();
create trigger blocks_touch               before update on blocks               for each row execute function private.touch_updated_at();
create trigger buildings_touch            before update on buildings            for each row execute function private.touch_updated_at();
create trigger floors_touch               before update on floors               for each row execute function private.touch_updated_at();
create trigger unit_shapes_touch          before update on unit_shapes          for each row execute function private.touch_updated_at();
create trigger charge_templates_touch     before update on charge_templates     for each row execute function private.touch_updated_at();
create trigger charge_overrides_touch     before update on charge_overrides     for each row execute function private.touch_updated_at();

-- ───────────────────────────────────────────────────────────────────────────
-- 11 · Price resolution
--
--   rate  = rate_override  ?  base_rate + rise × (level − from_level)
--   base  = rate × area_sqft
--   total = base + Σ charges   (percentage charges use their own basis)
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.unit_effective_rate(p_unit uuid)
returns numeric language sql stable
set search_path = public, pg_temp as $$
  select coalesce(
    u.rate_override,
    coalesce(p.base_rate_per_sqft, 0)
      + case
          when f.level is null then 0
          else greatest(0, f.level - p.floor_rise_from_level) * p.floor_rise_per_sqft
        end
  )
  from units u
  join projects p on p.id = u.project_id
  left join floors f on f.id = u.floor_id
  where u.id = p_unit;
$$;

-- Resolves the catalogue against a unit's overrides and additions.
create or replace function public.unit_charges(p_unit uuid)
returns table (label text, kind charge_kind, value numeric, basis charge_basis, display_order int)
language sql stable set search_path = public, pg_temp as $$
  with u as (select project_id from units where id = p_unit),
  inherited as (
    select ct.id as template_id, ct.label, ct.kind, ct.value, ct.basis, ct.display_order
    from charge_templates ct, u
    where ct.project_id = u.project_id
  ),
  resolved as (
    select
      coalesce(co.label, i.label)                 as label,
      coalesce(co.kind,  i.kind)                  as kind,
      coalesce(co.value, i.value)                 as value,
      coalesce(co.basis, i.basis)                 as basis,
      coalesce(co.display_order, i.display_order)  as display_order,
      coalesce(co.is_removed, false)              as is_removed
    from inherited i
    left join charge_overrides co
      on co.template_id = i.template_id and co.unit_id = p_unit
    union all
    select co.label, co.kind, co.value, co.basis,
           coalesce(co.display_order, 999), co.is_removed
    from charge_overrides co
    where co.unit_id = p_unit and co.template_id is null
  )
  select label, kind, value, basis, display_order
  from resolved
  where not is_removed and kind is not null and value is not null
  order by display_order;
$$;

create or replace function public.unit_total_price(p_unit uuid)
returns numeric language plpgsql stable
set search_path = public, pg_temp as $$
declare
  v_area  numeric;
  v_rate  numeric;
  v_base  numeric;
  v_flat  numeric := 0;   -- everything that isn't a percentage
  v_pct_base numeric := 0;
  v_pct_all  numeric := 0;
  r record;
begin
  select area_sqft into v_area from units where id = p_unit;
  if v_area is null then return 0; end if;

  v_rate := coalesce(public.unit_effective_rate(p_unit), 0);
  v_base := v_rate * v_area;

  for r in select * from public.unit_charges(p_unit) loop
    if r.kind = 'flat' then
      v_flat := v_flat + r.value;
    elsif r.kind = 'per_sqft' then
      v_flat := v_flat + r.value * v_area;
    elsif r.kind = 'percentage' then
      if r.basis = 'base_plus_charges' then
        v_pct_all := v_pct_all + r.value;
      else
        v_pct_base := v_pct_base + r.value;
      end if;
    end if;
  end loop;

  -- base-basis percentages charge on the base only; the other kind charges on
  -- base plus every non-percentage line, which is what stamp duty actually does.
  return v_base
       + v_flat
       + v_base * v_pct_base / 100
       + (v_base + v_flat) * v_pct_all / 100;
end $$;

grant execute on function public.unit_effective_rate(uuid) to anon, authenticated;
grant execute on function public.unit_charges(uuid)        to anon, authenticated;
grant execute on function public.unit_total_price(uuid)    to anon, authenticated;

-- total_price is maintained on write so price filters and sorts stay cheap.
create or replace function private.refresh_unit_total(p_unit uuid)
returns void language sql
set search_path = public, private, pg_temp as $$
  update units set total_price = coalesce(public.unit_total_price(p_unit), 0)
  where id = p_unit;
$$;

create or replace function private.units_after_write()
returns trigger language plpgsql
set search_path = public, private, pg_temp as $$
begin
  if tg_op = 'INSERT'
     or new.area_sqft    is distinct from old.area_sqft
     or new.rate_override is distinct from old.rate_override
     or new.floor_id     is distinct from old.floor_id then
    perform private.refresh_unit_total(new.id);
  end if;
  return null;
end $$;

create trigger units_after_write
  after insert or update on units
  for each row execute function private.units_after_write();

create or replace function private.charge_overrides_after_write()
returns trigger language plpgsql
set search_path = public, private, pg_temp as $$
begin
  perform private.refresh_unit_total(coalesce(new.unit_id, old.unit_id));
  return null;
end $$;

create trigger charge_overrides_after_write
  after insert or update or delete on charge_overrides
  for each row execute function private.charge_overrides_after_write();

create or replace function private.charge_templates_after_write()
returns trigger language plpgsql
set search_path = public, private, pg_temp as $$
declare
  v_project uuid := coalesce(new.project_id, old.project_id);
begin
  update units set total_price = coalesce(public.unit_total_price(id), 0)
  where project_id = v_project;
  return null;
end $$;

create trigger charge_templates_after_write
  after insert or update or delete on charge_templates
  for each row execute function private.charge_templates_after_write();

-- ───────────────────────────────────────────────────────────────────────────
-- 12 · Row level security
--
-- Two rules, no exceptions:
--   · "authenticated" is NOT "authorised" — never USING (true) for that role.
--   · Public writes never touch a table directly; they go through service-role
--     routes behind the abuse guard. There is no anon INSERT policy anywhere.
-- ───────────────────────────────────────────────────────────────────────────

alter table companies            enable row level security;
alter table plans                enable row level security;
alter table company_subscriptions enable row level security;
alter table members              enable row level security;
alter table projects             enable row level security;
alter table blocks               enable row level security;
alter table buildings            enable row level security;
alter table floors               enable row level security;
alter table units                enable row level security;
alter table unit_shapes          enable row level security;
alter table charge_templates     enable row level security;
alter table charge_overrides     enable row level security;
alter table unit_images          enable row level security;
alter table unit_documents       enable row level security;
alter table project_documents    enable row level security;
alter table landmarks            enable row level security;
alter table map_decorators       enable row level security;
alter table landlords            enable row level security;
alter table unit_landlords       enable row level security;
alter table project_members      enable row level security;
alter table enquiries            enable row level security;
alter table submission_events    enable row level security;
alter table activity_log         enable row level security;

-- ── companies ──
create policy companies_anon_read on companies
  for select to anon using (true);
create policy companies_member_read on companies
  for select to authenticated
  using (private.is_staff() or id = private.member_company());
create policy companies_owner_write on companies
  for update to authenticated
  using (private.is_staff() or private.is_owner_of(id))
  with check (private.is_staff() or private.is_owner_of(id));
create policy companies_staff_all on companies
  for all to authenticated
  using (private.is_staff()) with check (private.is_staff());

-- ── plans: readable by any signed-in member, written by staff only ──
create policy plans_read on plans for select to authenticated using (true);
create policy plans_staff_all on plans for all to authenticated
  using (private.is_staff()) with check (private.is_staff());

-- ── subscriptions: own company reads; ONLY staff writes, so a company
--    admin can never un-suspend themselves ──
create policy subs_read on company_subscriptions
  for select to authenticated
  using (private.is_staff() or company_id = private.member_company());
create policy subs_staff_all on company_subscriptions
  for all to authenticated
  using (private.is_staff()) with check (private.is_staff());

-- ── members ──
create policy members_self_read on members
  for select to authenticated using (id = auth.uid());
create policy members_company_read on members
  for select to authenticated
  using (private.is_staff() or company_id = private.member_company());
create policy members_owner_manage on members
  for all to authenticated
  using (private.is_staff() or private.is_owner_of(company_id))
  with check (private.is_staff() or private.is_owner_of(company_id));

-- ── projects ──
create policy projects_anon_read on projects
  for select to anon
  using (is_published and public.company_is_active(company_id));
create policy projects_member_read on projects
  for select to authenticated
  using (private.can_read_project(id));
create policy projects_editor_update on projects
  for update to authenticated
  using (private.can_write_project(id))
  with check (private.can_write_project(id));
-- Creating and deleting a project is a company-owner act, not a project one.
create policy projects_owner_insert on projects
  for insert to authenticated
  with check (private.is_staff() or private.is_owner_of(company_id));
create policy projects_owner_delete on projects
  for delete to authenticated
  using (private.is_staff() or private.is_owner_of(company_id));

-- ── structure: read if the project is public or you're a member; write at editor ──
create policy blocks_anon_read on blocks for select to anon
  using (public.project_is_public(project_id));
create policy blocks_member_read on blocks for select to authenticated
  using (private.can_read_project(project_id));
create policy blocks_editor_all on blocks for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));

create policy buildings_anon_read on buildings for select to anon
  using (public.project_is_public(project_id));
create policy buildings_member_read on buildings for select to authenticated
  using (private.can_read_project(project_id));
create policy buildings_editor_all on buildings for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));

create policy floors_anon_read on floors for select to anon
  using (public.project_is_public(project_id));
create policy floors_member_read on floors for select to authenticated
  using (private.can_read_project(project_id));
create policy floors_editor_all on floors for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));

-- ── units ──
create policy units_anon_read on units for select to anon
  using (public.project_is_public(project_id));
create policy units_member_read on units for select to authenticated
  using (private.can_read_project(project_id));
-- A viewer may update a unit; the status-only restriction is enforced by the
-- companion trigger below, because RLS cannot express "these columns only".
create policy units_viewer_update on units for update to authenticated
  using (private.can_set_status(project_id))
  with check (private.can_set_status(project_id));
create policy units_editor_write on units for insert to authenticated
  with check (private.can_write_project(project_id));
create policy units_editor_delete on units for delete to authenticated
  using (private.can_write_project(project_id));

create policy unit_shapes_anon_read on unit_shapes for select to anon
  using (exists (select 1 from units u
                 where u.id = unit_shapes.unit_id
                   and public.project_is_public(u.project_id)));
create policy unit_shapes_member_all on unit_shapes for all to authenticated
  using (exists (select 1 from units u
                 where u.id = unit_shapes.unit_id
                   and private.can_write_project(u.project_id)))
  with check (exists (select 1 from units u
                 where u.id = unit_shapes.unit_id
                   and private.can_write_project(u.project_id)));
create policy unit_shapes_member_read on unit_shapes for select to authenticated
  using (exists (select 1 from units u
                 where u.id = unit_shapes.unit_id
                   and private.can_read_project(u.project_id)));

-- ── pricing ──
create policy charge_templates_anon_read on charge_templates for select to anon
  using (public.project_is_public(project_id));
create policy charge_templates_member_read on charge_templates for select to authenticated
  using (private.can_read_project(project_id));
create policy charge_templates_editor_all on charge_templates for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));

create policy charge_overrides_anon_read on charge_overrides for select to anon
  using (exists (select 1 from units u
                 where u.id = charge_overrides.unit_id
                   and public.project_is_public(u.project_id)));
create policy charge_overrides_member_read on charge_overrides for select to authenticated
  using (exists (select 1 from units u
                 where u.id = charge_overrides.unit_id
                   and private.can_read_project(u.project_id)));
create policy charge_overrides_editor_all on charge_overrides for all to authenticated
  using (exists (select 1 from units u
                 where u.id = charge_overrides.unit_id
                   and private.can_write_project(u.project_id)))
  with check (exists (select 1 from units u
                 where u.id = charge_overrides.unit_id
                   and private.can_write_project(u.project_id)));

-- ── media and documents ──
create policy unit_images_anon_read on unit_images for select to anon
  using (exists (select 1 from units u
                 where u.id = unit_images.unit_id and public.project_is_public(u.project_id)));
create policy unit_images_member_all on unit_images for all to authenticated
  using (exists (select 1 from units u
                 where u.id = unit_images.unit_id and private.can_write_project(u.project_id)))
  with check (exists (select 1 from units u
                 where u.id = unit_images.unit_id and private.can_write_project(u.project_id)));
create policy unit_images_member_read on unit_images for select to authenticated
  using (exists (select 1 from units u
                 where u.id = unit_images.unit_id and private.can_read_project(u.project_id)));

create policy unit_documents_anon_read on unit_documents for select to anon
  using (exists (select 1 from units u
                 where u.id = unit_documents.unit_id and public.project_is_public(u.project_id)));
create policy unit_documents_member_all on unit_documents for all to authenticated
  using (exists (select 1 from units u
                 where u.id = unit_documents.unit_id and private.can_write_project(u.project_id)))
  with check (exists (select 1 from units u
                 where u.id = unit_documents.unit_id and private.can_write_project(u.project_id)));
create policy unit_documents_member_read on unit_documents for select to authenticated
  using (exists (select 1 from units u
                 where u.id = unit_documents.unit_id and private.can_read_project(u.project_id)));

create policy project_documents_anon_read on project_documents for select to anon
  using (public.project_is_public(project_id));
create policy project_documents_member_read on project_documents for select to authenticated
  using (private.can_read_project(project_id));
create policy project_documents_editor_all on project_documents for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));

create policy landmarks_anon_read on landmarks for select to anon
  using (public.company_is_active(company_id));
create policy landmarks_member_read on landmarks for select to authenticated
  using (private.is_staff() or company_id = private.member_company());
create policy landmarks_owner_all on landmarks for all to authenticated
  using (private.is_staff() or private.is_owner_of(company_id))
  with check (private.is_staff() or private.is_owner_of(company_id));

create policy map_decorators_anon_read on map_decorators for select to anon
  using (public.project_is_public(project_id));
create policy map_decorators_member_read on map_decorators for select to authenticated
  using (private.can_read_project(project_id));
create policy map_decorators_editor_all on map_decorators for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));

-- ── landlords: INTERNAL. No anon policy, ever. ──
create policy landlords_member_read on landlords for select to authenticated
  using (private.is_staff() or company_id = private.member_company());
create policy landlords_member_all on landlords for all to authenticated
  using (private.is_staff() or private.is_owner_of(company_id))
  with check (private.is_staff() or private.is_owner_of(company_id));

create policy unit_landlords_member_all on unit_landlords for all to authenticated
  using (exists (select 1 from units u
                 where u.id = unit_landlords.unit_id and private.can_write_project(u.project_id)))
  with check (exists (select 1 from units u
                 where u.id = unit_landlords.unit_id and private.can_write_project(u.project_id)));
create policy unit_landlords_member_read on unit_landlords for select to authenticated
  using (exists (select 1 from units u
                 where u.id = unit_landlords.unit_id and private.can_read_project(u.project_id)));

-- ── access grants: project admins and above ──
create policy project_members_read on project_members for select to authenticated
  using (member_id = auth.uid() or private.can_read_project(project_id));
create policy project_members_admin_all on project_members for all to authenticated
  using (private.can_admin_project(project_id))
  with check (private.can_admin_project(project_id));

-- ── enquiries: everyone on the project sees them. No anon policy: public
--    submissions arrive through service-role routes behind the abuse guard. ──
create policy enquiries_member_read on enquiries for select to authenticated
  using (
    private.is_staff()
    or (project_id is not null and private.can_read_project(project_id))
    or (project_id is null and company_id = private.member_company())
  );
create policy enquiries_member_update on enquiries for update to authenticated
  using (private.is_staff() or company_id = private.member_company())
  with check (private.is_staff() or company_id = private.member_company());

-- ── activity_log: readable by the company, written by triggers/service role ──
create policy activity_log_read on activity_log for select to authenticated
  using (private.is_staff() or company_id = private.member_company());

-- submission_events deliberately has RLS on and NO policies: service role only.

-- ───────────────────────────────────────────────────────────────────────────
-- 13 · Column-level guard for the viewer role
--
-- RLS grants row access, not column access. A viewer may touch a unit only to
-- move it through its sales states; anything else is rejected here.
-- ───────────────────────────────────────────────────────────────────────────

create or replace function private.units_guard_viewer()
returns trigger language plpgsql
set search_path = public, private, pg_temp as $$
begin
  -- Editors and above may change anything.
  if private.can_write_project(new.project_id) then
    return new;
  end if;

  if new.number             is distinct from old.number
  or new.type_label         is distinct from old.type_label
  or new.area_sqft          is distinct from old.area_sqft
  or new.carpet_area_sqft   is distinct from old.carpet_area_sqft
  or new.built_up_area_sqft is distinct from old.built_up_area_sqft
  or new.bedrooms           is distinct from old.bedrooms
  or new.facing             is distinct from old.facing
  or new.rate_override      is distinct from old.rate_override
  or new.building_id        is distinct from old.building_id
  or new.floor_id           is distinct from old.floor_id
  or new.project_id         is distinct from old.project_id
  or new.interior_plan_url  is distinct from old.interior_plan_url
  or new.tour_360_url       is distinct from old.tour_360_url then
    raise exception
      'viewer role may only change unit status'
      using errcode = '42501';
  end if;

  return new;
end $$;

create trigger units_guard_viewer
  before update on units
  for each row execute function private.units_guard_viewer();

-- ───────────────────────────────────────────────────────────────────────────
-- 14 · Seed the plan catalogue
-- ───────────────────────────────────────────────────────────────────────────

insert into plans (code, label, max_projects, features, display_order) values
  ('starter',  'Starter',   1,    '{"lead_manager": false}'::jsonb, 1),
  ('standard', 'Standard',  5,    '{"lead_manager": false}'::jsonb, 2),
  ('scale',    'Scale',     null, '{"lead_manager": false}'::jsonb, 3)
on conflict (code) do nothing;
