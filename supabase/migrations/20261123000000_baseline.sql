-- ============================================================================
-- BASELINE — live schema of Supabase project etwzcmtqprtoczxdkxga, 2026-11-23.
-- Generated from the live catalog by supabase/baseline/generate.sql (build.py).
-- It replaces the earlier history, kept in migrations/_pre_baseline/ for reference.
-- Scope: schemas public, private, archive, archive_private; storage.objects
-- policies; storage.buckets rows; the ensure_rls event trigger. No table data.
-- The live database already has all of this: it is recorded as applied there,
-- never re-run. It exists so a fresh database (branch, local) matches live.
-- ============================================================================

select pg_catalog.set_config('search_path', '', false);
set check_function_bodies = off;

create extension if not exists "pgcrypto" with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists "pg_stat_statements" with schema extensions;

-- ── 01. Schemas (3) ────────────────────

create schema if not exists archive;
create schema if not exists archive_private;
create schema if not exists private;

-- ── 02. Enum types (14) ────────────────────

create type archive.charge_type as enum ('percentage', 'flat', 'per_sqft');
create type archive.plot_facing as enum ('North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West');
create type archive.plot_status as enum ('available', 'booked', 'blocked', 'sold', 'negotiation');
create type archive.time_slot as enum ('morning', 'afternoon', 'evening');
create type public.building_kind as enum ('tower', 'villa', 'clubhouse', 'amenity');
create type public.charge_basis as enum ('base', 'base_plus_charges');
create type public.charge_kind as enum ('flat', 'per_sqft', 'percentage');
create type public.enquiry_kind as enum ('callback', 'site_visit', 'unit_enquiry');
create type public.floor_kind as enum ('residential', 'amenity', 'parking', 'refuge');
create type public.project_kind as enum ('plotted', 'apartment', 'villa', 'mixed');
create type public.project_role as enum ('viewer', 'editor', 'admin');
create type public.time_slot as enum ('morning', 'afternoon', 'evening');
create type public.unit_facing as enum ('North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West');
create type public.unit_status as enum ('available', 'negotiation', 'booked', 'sold', 'blocked');

-- ── 03. Tables (columns, defaults, not null) (46) ────────────────────

create table archive.admins (
  id uuid not null,
  email text not null,
  full_name text,
  is_active boolean default true,
  created_at timestamp with time zone default now(),
  otp_bypass boolean default false not null,
  company_id uuid
);
create table archive.callback_leads (
  id uuid default extensions.uuid_generate_v4() not null,
  name text not null,
  phone text not null,
  job_title text,
  preferred_time_slot archive.time_slot,
  preferred_date jsonb,
  created_at timestamp with time zone default now(),
  company_id uuid
);
create table archive.companies (
  id uuid default gen_random_uuid() not null,
  slug text not null,
  name text not null,
  legal_name text,
  tagline text,
  logo_url text,
  logo_white_url text,
  sublogo_url text,
  locality text,
  area text,
  region text,
  region_code text,
  postal_code text,
  keywords text[],
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table archive.company_settings (
  id integer default 1 not null,
  company_logo_url text,
  company_logo_white_url text,
  xsquared_logo_url text,
  updated_at timestamp with time zone default now()
);
create table archive.company_subscriptions (
  company_id uuid not null,
  status text default 'active'::text not null,
  plan text default 'standard'::text not null,
  trial_ends_at timestamp with time zone,
  current_period_end timestamp with time zone,
  billing_email text,
  gstin text,
  razorpay_customer_id text,
  razorpay_subscription_id text,
  notes text,
  updated_at timestamp with time zone default now() not null,
  included_projects integer default 1 not null,
  extra_projects integer default 0 not null,
  suspended_at timestamp with time zone,
  deletion_due_at timestamp with time zone
);
create table archive.landlords (
  id uuid default gen_random_uuid() not null,
  company_id uuid not null,
  name text not null,
  color text default '#6366f1'::text not null,
  created_at timestamp with time zone default now() not null
);
create table archive.landmarks (
  id uuid default extensions.uuid_generate_v4() not null,
  name text not null,
  latitude numeric not null,
  longitude numeric not null,
  created_at timestamp with time zone default now(),
  icon text default 'poi'::text not null,
  company_id uuid not null,
  image_url text,
  custom_icon_url text
);
create table archive.map_decorators (
  id uuid default gen_random_uuid() not null,
  project_id uuid not null,
  name text,
  image_url text not null,
  geo_bounds jsonb,
  display_order integer default 0 not null,
  opacity numeric default 1 not null,
  created_at timestamp with time zone default now() not null,
  cutout_image_url text
);
create table archive.plot_charges (
  id uuid default extensions.uuid_generate_v4() not null,
  plot_id uuid not null,
  label text not null,
  charge_type archive.charge_type not null,
  value numeric(10,4) not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now()
);
create table archive.plot_documents (
  id uuid default extensions.uuid_generate_v4() not null,
  plot_id uuid not null,
  display_name text not null,
  file_url text not null,
  created_at timestamp with time zone default now()
);
create table archive.plot_images (
  id uuid default extensions.uuid_generate_v4() not null,
  plot_id uuid not null,
  image_url text not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now()
);
create table archive.plot_landlords (
  plot_id uuid not null,
  landlord_id uuid not null
);
create table archive.plots (
  id uuid default extensions.uuid_generate_v4() not null,
  plot_identifier text not null,
  status archive.plot_status default 'available'::archive.plot_status not null,
  polygon_coordinates jsonb,
  width_ft integer,
  depth_ft integer,
  area_sqft numeric,
  facing archive.plot_facing,
  survey_number text,
  boundaries_description text,
  tour_360_url text,
  cost_per_sqft numeric(12,2),
  total_price numeric(12,2),
  status_changed_at timestamp with time zone default now(),
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  project_id uuid not null,
  phase_name text,
  site_dimension jsonb
);
create table archive.project_documents (
  id uuid default extensions.uuid_generate_v4() not null,
  project_id uuid not null,
  category text not null,
  kind text not null,
  title text not null,
  meta text,
  file_url text not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
create table archive.projects (
  id uuid default extensions.uuid_generate_v4() not null,
  name text not null,
  slug text not null,
  latitude numeric,
  longitude numeric,
  thumbnail_url text,
  brochure_url text,
  is_published boolean default false,
  created_at timestamp with time zone default now(),
  site_plan_image_url text,
  site_plan_width integer,
  site_plan_height integer,
  hero_image_url text,
  tile_images jsonb default '[]'::jsonb not null,
  description text,
  geo_bounds jsonb,
  floating_plane_image_url text,
  company_id uuid not null,
  map_overlay_image_url text,
  map_view_enabled boolean default true not null
);
create table archive.saas_leads (
  id uuid default gen_random_uuid() not null,
  name text not null,
  company_name text,
  phone text not null,
  city text,
  status text default 'new'::text not null,
  created_at timestamp with time zone default now() not null
);
create table archive.site_visit_bookings (
  id uuid default extensions.uuid_generate_v4() not null,
  name text not null,
  phone text not null,
  preferred_date date,
  preferred_time_slot archive.time_slot,
  project_id uuid,
  plot_id uuid,
  created_at timestamp with time zone default now(),
  company_id uuid
);
create table archive.submission_events (
  id uuid default gen_random_uuid() not null,
  kind text not null,
  ip_hash text,
  device_id text,
  phone text not null,
  created_at timestamp with time zone default now() not null
);
create table archive.subscription_notices (
  company_id uuid not null,
  notice_key text not null,
  sent_at timestamp with time zone default now() not null
);
create table public.activity_log (
  id uuid default gen_random_uuid() not null,
  company_id uuid,
  actor_id uuid,
  actor_email text,
  is_staff boolean default false not null,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  before jsonb,
  after jsonb,
  created_at timestamp with time zone default now() not null
);
create table public.blocks (
  id uuid default gen_random_uuid() not null,
  project_id uuid not null,
  company_id uuid not null,
  name text not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.buildings (
  id uuid default gen_random_uuid() not null,
  project_id uuid not null,
  company_id uuid not null,
  block_id uuid,
  name text not null,
  kind public.building_kind default 'tower'::public.building_kind not null,
  footprint jsonb,
  floor_height_m numeric default 3.2 not null,
  is_sellable boolean default true not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  phase_id uuid,
  possession_date date
);
create table public.charge_overrides (
  id uuid default gen_random_uuid() not null,
  unit_id uuid not null,
  template_id uuid,
  company_id uuid not null,
  label text,
  kind public.charge_kind,
  value numeric,
  basis public.charge_basis,
  is_removed boolean default false not null,
  display_order integer,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.charge_templates (
  id uuid default gen_random_uuid() not null,
  project_id uuid not null,
  company_id uuid not null,
  label text not null,
  kind public.charge_kind not null,
  value numeric not null,
  basis public.charge_basis default 'base'::public.charge_basis not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.companies (
  id uuid default gen_random_uuid() not null,
  slug text not null,
  name text not null,
  legal_name text,
  tagline text,
  logo_url text,
  logo_white_url text,
  sublogo_url text,
  locality text,
  area text,
  region text,
  region_code text,
  postal_code text,
  keywords text[],
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.company_subscriptions (
  company_id uuid not null,
  status text default 'active'::text not null,
  billing_email text,
  gstin text,
  notes text,
  suspended_at timestamp with time zone,
  updated_at timestamp with time zone default now() not null,
  max_projects integer,
  project_limit_mode text default 'total'::text not null,
  max_projects_by_kind jsonb default '{}'::jsonb not null,
  max_members integer,
  expires_at timestamp with time zone,
  suspend_grace_days integer default 14 not null,
  deleted_at timestamp with time zone,
  contract_amount numeric(12,2),
  contract_period text,
  per_project_amount numeric(12,2),
  currency text default 'INR'::text not null
);
create table public.enquiries (
  id uuid default gen_random_uuid() not null,
  company_id uuid not null,
  project_id uuid,
  unit_id uuid,
  kind public.enquiry_kind not null,
  name text not null,
  phone text not null,
  job_title text,
  preferred_date date,
  preferred_dates jsonb,
  preferred_time_slot public.time_slot,
  note text,
  created_at timestamp with time zone default now() not null
);
create table public.floors (
  id uuid default gen_random_uuid() not null,
  building_id uuid not null,
  project_id uuid not null,
  company_id uuid not null,
  level integer not null,
  label text not null,
  kind public.floor_kind default 'residential'::public.floor_kind not null,
  outline jsonb,
  plan_image_url text,
  plan_width integer,
  plan_height integer,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.health_runs (
  id uuid default gen_random_uuid() not null,
  ran_at timestamp with time zone default now() not null,
  trigger text not null,
  results jsonb not null
);
create table public.job_runs (
  id uuid default gen_random_uuid() not null,
  job text not null,
  started_at timestamp with time zone not null,
  finished_at timestamp with time zone not null,
  outcome text not null,
  detail jsonb default '{}'::jsonb not null
);
create table public.landlords (
  id uuid default gen_random_uuid() not null,
  company_id uuid not null,
  name text not null,
  color text,
  created_at timestamp with time zone default now() not null
);
create table public.landmarks (
  id uuid default gen_random_uuid() not null,
  company_id uuid not null,
  name text not null,
  latitude numeric not null,
  longitude numeric not null,
  icon text,
  custom_icon_url text,
  image_url text,
  created_at timestamp with time zone default now() not null
);
create table public.map_decorators (
  id uuid default gen_random_uuid() not null,
  project_id uuid not null,
  company_id uuid not null,
  name text,
  image_url text not null,
  cutout_image_url text,
  geo_bounds jsonb,
  opacity numeric default 1 not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
create table public.members (
  id uuid not null,
  company_id uuid,
  email text not null,
  full_name text,
  is_owner boolean default false not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  must_change_password boolean default false not null
);
create table public.phases (
  id uuid default gen_random_uuid() not null,
  project_id uuid not null,
  company_id uuid not null,
  name text not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.project_documents (
  id uuid default gen_random_uuid() not null,
  project_id uuid not null,
  company_id uuid not null,
  category text,
  kind text,
  title text not null,
  meta text,
  file_url text not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
create table public.project_members (
  project_id uuid not null,
  member_id uuid not null,
  role public.project_role default 'viewer'::public.project_role not null,
  granted_by uuid,
  created_at timestamp with time zone default now() not null
);
create table public.projects (
  id uuid default gen_random_uuid() not null,
  company_id uuid not null,
  slug text not null,
  name text not null,
  kind public.project_kind default 'plotted'::public.project_kind not null,
  description text,
  latitude numeric,
  longitude numeric,
  identifier_pattern text default '{number}'::text not null,
  base_rate_per_sqft numeric,
  floor_rise_per_sqft numeric default 0 not null,
  floor_rise_from_level integer default 0 not null,
  rera_number text,
  thumbnail_url text,
  hero_image_url text,
  brochure_url text,
  tile_images jsonb,
  site_plan_image_url text,
  site_plan_width integer,
  site_plan_height integer,
  map_overlay_image_url text,
  geo_bounds jsonb,
  is_published boolean default false not null,
  map_view_enabled boolean default true not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.ru_turns (
  id uuid default gen_random_uuid() not null,
  created_at timestamp with time zone default now() not null,
  user_id uuid not null,
  outcome text not null,
  refusal text,
  invalid_at text,
  model_error text,
  surface text,
  doc_kind text,
  read_only boolean default false not null,
  attachment text default 'none'::text not null,
  has_project boolean default false not null,
  has_requirement boolean default false not null,
  lean boolean default false not null,
  provider text,
  model text,
  tools_offered text[] default '{}'::text[] not null,
  tool_calls jsonb default '[]'::jsonb not null,
  steps integer default 0 not null,
  finish_reason text,
  tokens_in integer,
  tokens_out integer,
  ms_first_text integer,
  ms_total integer not null,
  hit_step_cap boolean default false not null,
  hit_token_cap boolean default false not null,
  hit_time_limit boolean default false not null,
  history_trimmed boolean default false not null,
  doc_as_index boolean default false not null,
  doc_updates integer default 0 not null,
  handed_off boolean default false not null,
  project_changed boolean default false not null
);
create table public.saas_leads (
  id uuid default gen_random_uuid() not null,
  name text not null,
  company_name text,
  phone text not null,
  city text,
  status text default 'new'::text not null,
  notes text,
  created_at timestamp with time zone default now() not null,
  email text,
  converted_company_id uuid
);
create table public.submission_events (
  id uuid default gen_random_uuid() not null,
  kind text not null,
  ip_hash text,
  device_id text,
  phone text,
  created_at timestamp with time zone default now() not null
);
create table public.unit_documents (
  id uuid default gen_random_uuid() not null,
  unit_id uuid not null,
  company_id uuid not null,
  display_name text not null,
  file_url text not null,
  created_at timestamp with time zone default now() not null
);
create table public.unit_images (
  id uuid default gen_random_uuid() not null,
  unit_id uuid not null,
  company_id uuid not null,
  image_url text not null,
  display_order integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
create table public.unit_landlords (
  unit_id uuid not null,
  landlord_id uuid not null
);
create table public.unit_shapes (
  id uuid default gen_random_uuid() not null,
  unit_id uuid not null,
  floor_id uuid,
  company_id uuid not null,
  polygon jsonb not null,
  is_primary boolean default true not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.units (
  id uuid default gen_random_uuid() not null,
  project_id uuid not null,
  company_id uuid not null,
  building_id uuid,
  floor_id uuid,
  number text not null,
  identifier text not null,
  type_label text,
  status public.unit_status default 'available'::public.unit_status not null,
  status_changed_at timestamp with time zone default now() not null,
  status_changed_by uuid,
  area_sqft numeric not null,
  carpet_area_sqft numeric,
  built_up_area_sqft numeric,
  bedrooms integer,
  facing public.unit_facing,
  rate_override numeric,
  total_price numeric default 0 not null,
  interior_plan_url text,
  tour_360_url text,
  width_ft numeric,
  depth_ft numeric,
  site_dimension jsonb,
  survey_number text,
  boundaries_description text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  phase_id uuid
);

-- ── 04. Functions (42) ────────────────────

CREATE OR REPLACE FUNCTION archive.check_submission_quota(p_kind text, p_ip_hash text, p_device_id text, p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_now         timestamptz := now();
  v_phone_limit int;
  v_phone_count int;
  v_ip_hour int; v_ip_day int; v_ip_distinct int;
  v_dev_hour int; v_dev_day int; v_dev_distinct int;
begin
  if p_kind not in ('booking','callback','saas') then
    return jsonb_build_object('allowed', false, 'reason', 'invalid_kind');
  end if;
  if p_phone is null or length(p_phone) = 0 then
    return jsonb_build_object('allowed', false, 'reason', 'invalid_phone');
  end if;

  -- opportunistic retention purge (indexed, cheap)
  delete from archive.submission_events where created_at < v_now - interval '30 days';

  -- per-phone, per-kind daily cap
  v_phone_limit := case when p_kind = 'callback' then 3 else 2 end;
  select count(*) into v_phone_count from archive.submission_events
    where phone = p_phone and kind = p_kind and created_at > v_now - interval '1 day';
  if v_phone_count >= v_phone_limit then
    return jsonb_build_object('allowed', false, 'reason', 'phone_limit');
  end if;

  -- per-IP caps + distinct-number spam detection
  if p_ip_hash is not null then
    select count(*) into v_ip_hour from archive.submission_events
      where ip_hash = p_ip_hash and created_at > v_now - interval '1 hour';
    select count(*) into v_ip_day from archive.submission_events
      where ip_hash = p_ip_hash and created_at > v_now - interval '1 day';
    select count(distinct phone) into v_ip_distinct from archive.submission_events
      where ip_hash = p_ip_hash and created_at > v_now - interval '1 hour';
    if v_ip_hour >= 8 or v_ip_day >= 20 then
      return jsonb_build_object('allowed', false, 'reason', 'ip_rate');
    end if;
    if v_ip_distinct >= 3 and p_phone not in (
        select phone from archive.submission_events
        where ip_hash = p_ip_hash and created_at > v_now - interval '1 hour') then
      return jsonb_build_object('allowed', false, 'reason', 'ip_distinct_phones');
    end if;
  end if;

  -- per-device caps + distinct-number spam detection
  if p_device_id is not null then
    select count(*) into v_dev_hour from archive.submission_events
      where device_id = p_device_id and created_at > v_now - interval '1 hour';
    select count(*) into v_dev_day from archive.submission_events
      where device_id = p_device_id and created_at > v_now - interval '1 day';
    select count(distinct phone) into v_dev_distinct from archive.submission_events
      where device_id = p_device_id and created_at > v_now - interval '1 hour';
    if v_dev_hour >= 5 or v_dev_day >= 15 then
      return jsonb_build_object('allowed', false, 'reason', 'device_rate');
    end if;
    if v_dev_distinct >= 3 and p_phone not in (
        select phone from archive.submission_events
        where device_id = p_device_id and created_at > v_now - interval '1 hour') then
      return jsonb_build_object('allowed', false, 'reason', 'device_distinct_phones');
    end if;
  end if;

  insert into archive.submission_events (kind, ip_hash, device_id, phone)
  values (p_kind, p_ip_hash, p_device_id, p_phone);

  return jsonb_build_object('allowed', true);
end;
$function$;
CREATE OR REPLACE FUNCTION archive.company_is_active(target uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select cs.status not in ('suspended','canceled')
       from archive.company_subscriptions cs
      where cs.company_id = target),
    true);
$function$;
CREATE OR REPLACE FUNCTION archive.enforce_publish_allowance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  allowance integer;
  used integer;
begin
  if new.is_published is distinct from true then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.is_published = true then
    return new;
  end if;

  select coalesce(cs.included_projects, 1) + coalesce(cs.extra_projects, 0)
    into allowance
    from archive.company_subscriptions cs
   where cs.company_id = new.company_id;
  if allowance is null then
    allowance := 1; -- no subscription row yet ⇒ base plan
  end if;

  select count(*) into used
    from archive.projects p
   where p.company_id = new.company_id
     and p.is_published
     and p.id <> new.id;

  if used >= allowance then
    raise exception 'PUBLISH_LIMIT: plan includes % published project(s) and % are already live. Unpublish one or contact BookSFT to add more projects.', allowance, used;
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION archive.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;
CREATE OR REPLACE FUNCTION archive.run_subscription_lifecycle(grace_days integer DEFAULT 7, buffer_days integer DEFAULT 90)
 RETURNS TABLE(company_id uuid, action text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return query
  update archive.company_subscriptions cs
     set status = 'past_due'
   where (cs.status = 'active'   and cs.current_period_end is not null and cs.current_period_end < now())
      or (cs.status = 'trialing' and cs.trial_ends_at     is not null and cs.trial_ends_at     < now())
  returning cs.company_id, 'past_due'::text;

  return query
  update archive.company_subscriptions cs
     set status = 'suspended'
   where cs.status = 'past_due'
     and coalesce(cs.current_period_end, cs.trial_ends_at) is not null
     and coalesce(cs.current_period_end, cs.trial_ends_at) < now() - make_interval(days => grace_days)
  returning cs.company_id, 'suspended'::text;

  return query
  update archive.company_subscriptions cs
     set deletion_due_at = now()
   where cs.status = 'suspended'
     and cs.deletion_due_at is null
     and cs.suspended_at is not null
     and cs.suspended_at < now() - make_interval(days => buffer_days)
  returning cs.company_id, 'deletion_due'::text;
end;
$function$;
CREATE OR REPLACE FUNCTION archive.subscription_status_bookkeeping()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.status = 'suspended'
     and (tg_op = 'INSERT' or old.status is distinct from 'suspended') then
    new.suspended_at := coalesce(new.suspended_at, now());
  elsif new.status in ('active', 'trialing') then
    new.suspended_at := null;
    new.deletion_due_at := null;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION archive.update_status_changed_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    NEW.status_changed_at = NOW();
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION archive.update_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION archive_private.admin_can_access_plot(target_plot uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from archive.admins a
    where a.id = auth.uid() and a.is_active
      and (a.company_id is null
           or exists (select 1 from archive.plots pl
                      join archive.projects p on p.id = pl.project_id
                      where pl.id = target_plot and p.company_id = a.company_id))
  );
$function$;
CREATE OR REPLACE FUNCTION archive_private.admin_can_access_project(target_project uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from archive.admins a
    where a.id = auth.uid() and a.is_active
      and (a.company_id is null
           or exists (select 1 from archive.projects p
                      where p.id = target_project and p.company_id = a.company_id))
  );
$function$;
CREATE OR REPLACE FUNCTION archive_private.admin_has_company_access(target_company uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from archive.admins a
    where a.id = auth.uid() and a.is_active
      and (a.company_id is null or a.company_id = target_company)
  );
$function$;
CREATE OR REPLACE FUNCTION archive_private.enforce_plot_landlord_company()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not exists (
    select 1
    from archive.landlords l
    join archive.plots p on p.id = new.plot_id
    join archive.projects pr on pr.id = p.project_id
    where l.id = new.landlord_id
      and l.company_id = pr.company_id
  ) then
    raise exception 'landlord and plot belong to different companies';
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION archive_private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from archive.admins a
    where a.id = auth.uid() and a.is_active
  );
$function$;
CREATE OR REPLACE FUNCTION archive_private.is_super_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from archive.admins a
    where a.id = auth.uid() and a.is_active and a.company_id is null
  );
$function$;
CREATE OR REPLACE FUNCTION archive_private.set_project_company()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.company_id is null then
    select a.company_id into new.company_id
    from archive.admins a
    where a.id = auth.uid() and a.is_active;
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION archive_private.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION private.can_admin_project(p_project uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
  select private.project_rank(p_project) >= 3;
$function$;
CREATE OR REPLACE FUNCTION private.can_read_project(p_project uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
  select private.project_rank(p_project) >= 1;
$function$;
CREATE OR REPLACE FUNCTION private.can_set_status(p_project uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
  select private.project_rank(p_project) >= 1;
$function$;
CREATE OR REPLACE FUNCTION private.can_write_project(p_project uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
  select private.project_rank(p_project) >= 2;
$function$;
CREATE OR REPLACE FUNCTION private.charge_overrides_after_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
  perform private.refresh_unit_total(coalesce(new.unit_id, old.unit_id));
  return null;
end $function$;
CREATE OR REPLACE FUNCTION private.charge_templates_after_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_project uuid := coalesce(new.project_id, old.project_id);
begin
  update units set total_price = coalesce(public.unit_total_price(id), 0)
  where project_id = v_project;
  return null;
end $function$;
CREATE OR REPLACE FUNCTION private.compose_identifier(p_project_id uuid, p_building_id uuid, p_floor_id uuid, p_number text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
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

  v_out := regexp_replace(v_out, '^[-/_ ]+', '');
  v_out := regexp_replace(v_out, '[-/_ ]+$', '');
  v_out := regexp_replace(v_out, '([-/_ ])[-/_ ]+', '\1', 'g');
  return v_out;
end $function$;
CREATE OR REPLACE FUNCTION private.enforce_member_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  s    public.company_subscriptions%rowtype;
  used int;
begin
  if new.company_id is null then return new; end if;     -- platform staff
  if not new.is_active then return new; end if;          -- only active seats count

  if tg_op = 'UPDATE'
     and old.is_active
     and old.company_id is not distinct from new.company_id then
    return new;
  end if;

  select * into s from public.company_subscriptions where company_id = new.company_id;
  if not found or s.max_members is null then return new; end if;

  perform pg_advisory_xact_lock(hashtextextended('members:' || new.company_id::text, 0));

  select count(*) into used
    from public.members m
   where m.company_id = new.company_id and m.is_active and m.id <> new.id;

  if used >= s.max_members then
    raise exception
      'Member limit reached — this account allows % active member(s) and already has %.',
      s.max_members, used
      using hint = 'Deactivate someone, or ask for a higher limit.';
  end if;

  return new;
end $function$;
CREATE OR REPLACE FUNCTION private.enforce_project_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  s    public.company_subscriptions%rowtype;
  used int;
  cap  int;
begin
  -- Only a project that is (or is becoming) published can breach anything.
  if not new.is_published then return new; end if;

  -- An update that leaves it published and moves neither company nor kind is
  -- not a new publish: it was already counted.
  if tg_op = 'UPDATE'
     and old.is_published
     and old.company_id is not distinct from new.company_id
     and old.kind       is not distinct from new.kind then
    return new;
  end if;

  select * into s from public.company_subscriptions where company_id = new.company_id;
  if not found then return new; end if;

  perform pg_advisory_xact_lock(hashtextextended(new.company_id::text, 0));

  if s.project_limit_mode = 'per_type' then
    -- A kind that is not listed is not sold. Missing key = 0, never unlimited.
    cap := coalesce((s.max_projects_by_kind ->> (new.kind::text))::int, 0);
    select count(*) into used
      from public.projects p
     where p.company_id = new.company_id
       and p.kind = new.kind
       and p.is_published
       and p.id <> new.id;
    if used >= cap then
      raise exception
        'Publish limit reached — this account allows % published % project(s) and already has %.',
        cap, new.kind, used
        using hint = 'Unpublish another one, or ask your account manager to raise the limit.';
    end if;
  else
    if s.max_projects is null then return new; end if;
    select count(*) into used
      from public.projects p
     where p.company_id = new.company_id and p.is_published and p.id <> new.id;
    if used >= s.max_projects then
      raise exception
        'Publish limit reached — this account allows % published project(s) and already has %.',
        s.max_projects, used
        using hint = 'Unpublish another one, or ask your account manager to raise the limit.';
    end if;
  end if;

  return new;
end $function$;
CREATE OR REPLACE FUNCTION private.inherit_company_from_project()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
  select p.company_id into new.company_id from projects p where p.id = new.project_id;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION private.inherit_company_from_unit()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
  select u.company_id into new.company_id from units u where u.id = new.unit_id;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION private.is_owner_of(p_company uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
  select exists (
    select 1 from members m
    where m.id = auth.uid() and m.is_active and m.is_owner and m.company_id = p_company
  );
$function$;
CREATE OR REPLACE FUNCTION private.is_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
  select exists (
    select 1 from members m
    where m.id = auth.uid() and m.is_active and m.company_id is null
  );
$function$;
CREATE OR REPLACE FUNCTION private.member_company()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
  select m.company_id from members m where m.id = auth.uid() and m.is_active;
$function$;
CREATE OR REPLACE FUNCTION private.project_rank(p_project uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION private.projects_after_price_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
  update units
     set total_price = coalesce(public.unit_total_price(id), 0)
   where project_id = new.id;
  return null;
end $function$;
CREATE OR REPLACE FUNCTION private.refresh_unit_total(p_unit uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
  update units set total_price = coalesce(public.unit_total_price(p_unit), 0)
  where id = p_unit;
$function$;
CREATE OR REPLACE FUNCTION private.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.updated_at := now();
  return new;
end $function$;
CREATE OR REPLACE FUNCTION private.units_after_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
  if tg_op = 'INSERT'
     or new.area_sqft     is distinct from old.area_sqft
     or new.rate_override is distinct from old.rate_override
     or new.floor_id      is distinct from old.floor_id then
    perform private.refresh_unit_total(new.id);
  end if;
  return null;
end $function$;
CREATE OR REPLACE FUNCTION private.units_before_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION private.units_guard_viewer()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
begin
  -- Written by another trigger, not by a person: the formula owns these.
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if private.can_write_project(new.project_id) then
    return new;
  end if;

  -- Allowlist, so a column added to `units` later is guarded by default.
  -- status_changed_at / status_changed_by and updated_at move legitimately
  -- with a status change, set by their own triggers.
  if (to_jsonb(new) - 'status' - 'status_changed_at' - 'status_changed_by' - 'updated_at')
     is distinct from
     (to_jsonb(old) - 'status' - 'status_changed_at' - 'status_changed_by' - 'updated_at') then
    raise exception 'viewer role may only change unit status'
      using errcode = '42501';
  end if;

  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.company_is_active(p_company uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(
    (select s.status = 'active'
       from company_subscriptions s where s.company_id = p_company),
    true
  );
$function$;
CREATE OR REPLACE FUNCTION public.project_is_public(p_project uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists (
    select 1 from projects p
    where p.id = p_project and p.is_published and public.company_is_active(p.company_id)
  );
$function$;
CREATE OR REPLACE FUNCTION public.unit_charges(p_unit uuid)
 RETURNS TABLE(label text, kind public.charge_kind, value numeric, basis public.charge_basis, display_order integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
      coalesce(co.display_order, i.display_order) as display_order,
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
$function$;
CREATE OR REPLACE FUNCTION public.unit_effective_rate(p_unit uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION public.unit_total_price(p_unit uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_area     numeric;
  v_rate     numeric;
  v_base     numeric;
  v_flat     numeric := 0;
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

  return v_base
       + v_flat
       + v_base * v_pct_base / 100
       + (v_base + v_flat) * v_pct_all / 100;
end $function$;

-- ── 05. Primary key, unique and check constraints (107) ────────────────────

alter table only archive.admins add constraint admins_pkey PRIMARY KEY (id);
alter table only archive.admins add constraint admins_email_key UNIQUE (email);
alter table only archive.callback_leads add constraint callback_leads_pkey PRIMARY KEY (id);
alter table only archive.companies add constraint companies_slug_format CHECK ((slug ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$'::text));
alter table only archive.companies add constraint companies_slug_reserved CHECK ((slug <> ALL (ARRAY['admin'::text, 'www'::text, 'api'::text, 'app'::text, 'mail'::text, 'ftp'::text, 'smtp'::text, 'static'::text, 'assets'::text, 'cdn'::text, 'booksft'::text, 'xploresft'::text, 'vercel'::text])));
alter table only archive.companies add constraint companies_pkey PRIMARY KEY (id);
alter table only archive.companies add constraint companies_slug_key UNIQUE (slug);
alter table only archive.company_settings add constraint company_settings_singleton CHECK ((id = 1));
alter table only archive.company_settings add constraint company_settings_pkey PRIMARY KEY (id);
alter table only archive.company_subscriptions add constraint company_subscriptions_status_check CHECK ((status = ANY (ARRAY['trialing'::text, 'active'::text, 'past_due'::text, 'suspended'::text, 'canceled'::text])));
alter table only archive.company_subscriptions add constraint company_subscriptions_pkey PRIMARY KEY (company_id);
alter table only archive.landlords add constraint landlords_color_hex CHECK ((color ~ '^#[0-9a-fA-F]{6}$'::text));
alter table only archive.landlords add constraint landlords_pkey PRIMARY KEY (id);
alter table only archive.landlords add constraint landlords_company_id_name_key UNIQUE (company_id, name);
alter table only archive.landmarks add constraint landmarks_pkey PRIMARY KEY (id);
alter table only archive.map_decorators add constraint map_decorators_pkey PRIMARY KEY (id);
alter table only archive.plot_charges add constraint plot_charges_pkey PRIMARY KEY (id);
alter table only archive.plot_documents add constraint plot_documents_pkey PRIMARY KEY (id);
alter table only archive.plot_images add constraint plot_images_pkey PRIMARY KEY (id);
alter table only archive.plot_landlords add constraint plot_landlords_pkey PRIMARY KEY (plot_id, landlord_id);
alter table only archive.plots add constraint plots_pkey PRIMARY KEY (id);
alter table only archive.project_documents add constraint project_documents_category_check CHECK ((category = ANY (ARRAY['legal'::text, 'layout'::text, 'brochure'::text, 'media'::text])));
alter table only archive.project_documents add constraint project_documents_kind_check CHECK ((kind = ANY (ARRAY['pdf'::text, 'sheet'::text, 'video'::text, 'image'::text, 'link'::text])));
alter table only archive.project_documents add constraint project_documents_pkey PRIMARY KEY (id);
alter table only archive.projects add constraint projects_pkey PRIMARY KEY (id);
alter table only archive.projects add constraint projects_company_slug_key UNIQUE (company_id, slug);
alter table only archive.saas_leads add constraint saas_leads_status_check CHECK ((status = ANY (ARRAY['new'::text, 'contacted'::text, 'closed'::text])));
alter table only archive.saas_leads add constraint saas_leads_pkey PRIMARY KEY (id);
alter table only archive.site_visit_bookings add constraint site_visit_bookings_pkey PRIMARY KEY (id);
alter table only archive.submission_events add constraint submission_events_kind_check CHECK ((kind = ANY (ARRAY['booking'::text, 'callback'::text])));
alter table only archive.submission_events add constraint submission_events_pkey PRIMARY KEY (id);
alter table only archive.subscription_notices add constraint subscription_notices_pkey PRIMARY KEY (company_id, notice_key);
alter table only public.activity_log add constraint activity_log_pkey PRIMARY KEY (id);
alter table only public.blocks add constraint blocks_pkey PRIMARY KEY (id);
alter table only public.buildings add constraint buildings_floor_height_m_check CHECK ((floor_height_m > (0)::numeric));
alter table only public.buildings add constraint buildings_pkey PRIMARY KEY (id);
alter table only public.charge_overrides add constraint charge_overrides_pkey PRIMARY KEY (id);
alter table only public.charge_overrides add constraint charge_overrides_unit_id_template_id_key UNIQUE (unit_id, template_id);
alter table only public.charge_templates add constraint charge_templates_pkey PRIMARY KEY (id);
alter table only public.companies add constraint companies_slug_format CHECK ((slug ~ '^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$'::text));
alter table only public.companies add constraint companies_slug_reserved CHECK ((slug <> ALL (ARRAY['admin'::text, 'www'::text, 'api'::text, 'app'::text, 'mail'::text, 'ftp'::text, 'smtp'::text, 'static'::text, 'assets'::text, 'cdn'::text, 'booksft'::text, 'xploresft'::text, 'vercel'::text])));
alter table only public.companies add constraint companies_pkey PRIMARY KEY (id);
alter table only public.companies add constraint companies_slug_key UNIQUE (slug);
alter table only public.company_subscriptions add constraint company_subscriptions_caps_check CHECK ((((max_projects IS NULL) OR (max_projects >= 0)) AND ((max_members IS NULL) OR (max_members >= 0)) AND (suspend_grace_days >= 0) AND (jsonb_typeof(max_projects_by_kind) = 'object'::text)));
alter table only public.company_subscriptions add constraint company_subscriptions_limit_mode_check CHECK ((project_limit_mode = ANY (ARRAY['total'::text, 'per_type'::text])));
alter table only public.company_subscriptions add constraint company_subscriptions_period_check CHECK (((contract_period IS NULL) OR (contract_period = ANY (ARRAY['monthly'::text, 'annual'::text, 'one_time'::text]))));
alter table only public.company_subscriptions add constraint company_subscriptions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'suspended'::text, 'deleted'::text])));
alter table only public.company_subscriptions add constraint company_subscriptions_pkey PRIMARY KEY (company_id);
alter table only public.enquiries add constraint enquiries_pkey PRIMARY KEY (id);
alter table only public.floors add constraint floors_pkey PRIMARY KEY (id);
alter table only public.floors add constraint floors_building_id_level_key UNIQUE (building_id, level);
alter table only public.health_runs add constraint health_runs_results_check CHECK ((jsonb_typeof(results) = 'object'::text));
alter table only public.health_runs add constraint health_runs_trigger_check CHECK ((trigger = ANY (ARRAY['schedule'::text, 'page'::text, 'live'::text])));
alter table only public.health_runs add constraint health_runs_pkey PRIMARY KEY (id);
alter table only public.job_runs add constraint job_runs_detail_check CHECK ((jsonb_typeof(detail) = 'object'::text));
alter table only public.job_runs add constraint job_runs_job_check CHECK ((job = ANY (ARRAY['close_expired'::text, 'sheet_matches'::text, 'health'::text])));
alter table only public.job_runs add constraint job_runs_outcome_check CHECK ((outcome = ANY (ARRAY['ok'::text, 'failed'::text])));
alter table only public.job_runs add constraint job_runs_pkey PRIMARY KEY (id);
alter table only public.landlords add constraint landlords_pkey PRIMARY KEY (id);
alter table only public.landmarks add constraint landmarks_pkey PRIMARY KEY (id);
alter table only public.map_decorators add constraint map_decorators_pkey PRIMARY KEY (id);
alter table only public.members add constraint members_staff_not_owner CHECK (((company_id IS NOT NULL) OR (is_owner = false)));
alter table only public.members add constraint members_pkey PRIMARY KEY (id);
alter table only public.phases add constraint phases_pkey PRIMARY KEY (id);
alter table only public.project_documents add constraint project_documents_pkey PRIMARY KEY (id);
alter table only public.project_members add constraint project_members_pkey PRIMARY KEY (project_id, member_id);
alter table only public.projects add constraint projects_base_rate_per_sqft_check CHECK ((base_rate_per_sqft >= (0)::numeric));
alter table only public.projects add constraint projects_floor_rise_per_sqft_check CHECK ((floor_rise_per_sqft >= (0)::numeric));
alter table only public.projects add constraint projects_slug_format CHECK ((slug ~ '^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$'::text));
alter table only public.projects add constraint projects_pkey PRIMARY KEY (id);
alter table only public.projects add constraint projects_company_id_slug_key UNIQUE (company_id, slug);
alter table only public.ru_turns add constraint ru_turns_attachment_check CHECK ((attachment = ANY (ARRAY['none'::text, 'sheet'::text, 'pdf'::text, 'deck'::text])));
alter table only public.ru_turns add constraint ru_turns_doc_kind_check CHECK (((doc_kind IS NULL) OR (length(doc_kind) <= 40)));
alter table only public.ru_turns add constraint ru_turns_doc_updates_check CHECK ((doc_updates >= 0));
alter table only public.ru_turns add constraint ru_turns_finish_reason_check CHECK (((finish_reason IS NULL) OR (length(finish_reason) <= 40)));
alter table only public.ru_turns add constraint ru_turns_invalid_at_check CHECK (((invalid_at IS NULL) OR (length(invalid_at) <= 200)));
alter table only public.ru_turns add constraint ru_turns_model_check CHECK (((model IS NULL) OR (length(model) <= 80)));
alter table only public.ru_turns add constraint ru_turns_model_error_check CHECK (((model_error IS NULL) OR (model_error = ANY (ARRAY['timeout'::text, 'rate_limited'::text, 'credentials'::text, 'connection'::text, 'other'::text]))));
alter table only public.ru_turns add constraint ru_turns_ms_first_text_check CHECK (((ms_first_text IS NULL) OR (ms_first_text >= 0)));
alter table only public.ru_turns add constraint ru_turns_ms_total_check CHECK ((ms_total >= 0));
alter table only public.ru_turns add constraint ru_turns_outcome_check CHECK ((outcome = ANY (ARRAY['answered'::text, 'refused'::text, 'failed'::text, 'stopped'::text])));
alter table only public.ru_turns add constraint ru_turns_provider_check CHECK (((provider IS NULL) OR (length(provider) <= 80)));
alter table only public.ru_turns add constraint ru_turns_refusal_check CHECK (((refusal IS NULL) OR (refusal = ANY (ARRAY['rate_limited'::text, 'unreadable_body'::text, 'invalid_request'::text, 'bad_document'::text, 'wrong_document'::text, 'not_configured'::text]))));
alter table only public.ru_turns add constraint ru_turns_steps_check CHECK ((steps >= 0));
alter table only public.ru_turns add constraint ru_turns_surface_check CHECK (((surface IS NULL) OR (surface = ANY (ARRAY['page'::text, 'dock'::text]))));
alter table only public.ru_turns add constraint ru_turns_tokens_in_check CHECK (((tokens_in IS NULL) OR (tokens_in >= 0)));
alter table only public.ru_turns add constraint ru_turns_tokens_out_check CHECK (((tokens_out IS NULL) OR (tokens_out >= 0)));
alter table only public.ru_turns add constraint ru_turns_tool_calls_check CHECK (((jsonb_typeof(tool_calls) = 'array'::text) AND (jsonb_array_length(tool_calls) <= 64)));
alter table only public.ru_turns add constraint ru_turns_tools_offered_check CHECK ((cardinality(tools_offered) <= 64));
alter table only public.ru_turns add constraint ru_turns_pkey PRIMARY KEY (id);
alter table only public.saas_leads add constraint saas_leads_status_check CHECK ((status = ANY (ARRAY['new'::text, 'contacted'::text, 'qualified'::text, 'won'::text, 'lost'::text])));
alter table only public.saas_leads add constraint saas_leads_pkey PRIMARY KEY (id);
alter table only public.submission_events add constraint submission_events_pkey PRIMARY KEY (id);
alter table only public.unit_documents add constraint unit_documents_pkey PRIMARY KEY (id);
alter table only public.unit_images add constraint unit_images_pkey PRIMARY KEY (id);
alter table only public.unit_landlords add constraint unit_landlords_pkey PRIMARY KEY (unit_id, landlord_id);
alter table only public.unit_shapes add constraint unit_shapes_pkey PRIMARY KEY (id);
alter table only public.unit_shapes add constraint unit_shapes_unit_id_floor_id_key UNIQUE (unit_id, floor_id);
alter table only public.units add constraint units_area_sqft_check CHECK ((area_sqft > (0)::numeric));
alter table only public.units add constraint units_bedrooms_check CHECK ((bedrooms >= 0));
alter table only public.units add constraint units_built_up_area_sqft_check CHECK ((built_up_area_sqft > (0)::numeric));
alter table only public.units add constraint units_carpet_area_sqft_check CHECK ((carpet_area_sqft > (0)::numeric));
alter table only public.units add constraint units_floor_needs_building CHECK (((floor_id IS NULL) OR (building_id IS NOT NULL)));
alter table only public.units add constraint units_identifier_not_reserved CHECK ((lower(identifier) <> ALL (ARRAY['plan'::text, 'map'::text, 'documents'::text])));
alter table only public.units add constraint units_rate_override_check CHECK ((rate_override >= (0)::numeric));
alter table only public.units add constraint units_pkey PRIMARY KEY (id);
alter table only public.units add constraint units_project_id_identifier_key UNIQUE (project_id, identifier);

-- ── 06. Foreign keys (69) ────────────────────

alter table only archive.admins add constraint admins_company_id_fkey FOREIGN KEY (company_id) REFERENCES archive.companies(id) ON DELETE SET NULL;
alter table only archive.admins add constraint admins_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table only archive.callback_leads add constraint callback_leads_company_id_fkey FOREIGN KEY (company_id) REFERENCES archive.companies(id) ON DELETE SET NULL;
alter table only archive.company_subscriptions add constraint company_subscriptions_company_id_fkey FOREIGN KEY (company_id) REFERENCES archive.companies(id) ON DELETE CASCADE;
alter table only archive.landlords add constraint landlords_company_id_fkey FOREIGN KEY (company_id) REFERENCES archive.companies(id) ON DELETE CASCADE;
alter table only archive.landmarks add constraint landmarks_company_id_fkey FOREIGN KEY (company_id) REFERENCES archive.companies(id) ON DELETE CASCADE;
alter table only archive.map_decorators add constraint map_decorators_project_id_fkey FOREIGN KEY (project_id) REFERENCES archive.projects(id) ON DELETE CASCADE;
alter table only archive.plot_charges add constraint plot_charges_plot_id_fkey FOREIGN KEY (plot_id) REFERENCES archive.plots(id) ON DELETE CASCADE;
alter table only archive.plot_documents add constraint plot_documents_plot_id_fkey FOREIGN KEY (plot_id) REFERENCES archive.plots(id) ON DELETE CASCADE;
alter table only archive.plot_images add constraint plot_images_plot_id_fkey FOREIGN KEY (plot_id) REFERENCES archive.plots(id) ON DELETE CASCADE;
alter table only archive.plot_landlords add constraint plot_landlords_landlord_id_fkey FOREIGN KEY (landlord_id) REFERENCES archive.landlords(id) ON DELETE CASCADE;
alter table only archive.plot_landlords add constraint plot_landlords_plot_id_fkey FOREIGN KEY (plot_id) REFERENCES archive.plots(id) ON DELETE CASCADE;
alter table only archive.plots add constraint plots_project_id_fkey FOREIGN KEY (project_id) REFERENCES archive.projects(id) ON DELETE CASCADE;
alter table only archive.project_documents add constraint project_documents_project_id_fkey FOREIGN KEY (project_id) REFERENCES archive.projects(id) ON DELETE CASCADE;
alter table only archive.projects add constraint projects_company_id_fkey FOREIGN KEY (company_id) REFERENCES archive.companies(id) ON DELETE RESTRICT;
alter table only archive.site_visit_bookings add constraint site_visit_bookings_company_id_fkey FOREIGN KEY (company_id) REFERENCES archive.companies(id) ON DELETE SET NULL;
alter table only archive.site_visit_bookings add constraint site_visit_bookings_plot_id_fkey FOREIGN KEY (plot_id) REFERENCES archive.plots(id) ON DELETE SET NULL;
alter table only archive.site_visit_bookings add constraint site_visit_bookings_project_id_fkey FOREIGN KEY (project_id) REFERENCES archive.projects(id) ON DELETE SET NULL;
alter table only archive.subscription_notices add constraint subscription_notices_company_id_fkey FOREIGN KEY (company_id) REFERENCES archive.companies(id) ON DELETE CASCADE;
alter table only public.activity_log add constraint activity_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.members(id) ON DELETE SET NULL;
alter table only public.activity_log add constraint activity_log_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.blocks add constraint blocks_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.blocks add constraint blocks_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
alter table only public.buildings add constraint buildings_block_id_fkey FOREIGN KEY (block_id) REFERENCES public.blocks(id) ON DELETE SET NULL;
alter table only public.buildings add constraint buildings_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.buildings add constraint buildings_phase_id_fkey FOREIGN KEY (phase_id) REFERENCES public.phases(id) ON DELETE SET NULL;
alter table only public.buildings add constraint buildings_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
alter table only public.charge_overrides add constraint charge_overrides_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.charge_overrides add constraint charge_overrides_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.charge_templates(id) ON DELETE CASCADE;
alter table only public.charge_overrides add constraint charge_overrides_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE CASCADE;
alter table only public.charge_templates add constraint charge_templates_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.charge_templates add constraint charge_templates_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
alter table only public.company_subscriptions add constraint company_subscriptions_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.enquiries add constraint enquiries_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.enquiries add constraint enquiries_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;
alter table only public.enquiries add constraint enquiries_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE SET NULL;
alter table only public.floors add constraint floors_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id) ON DELETE CASCADE;
alter table only public.floors add constraint floors_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.floors add constraint floors_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
alter table only public.landlords add constraint landlords_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.landmarks add constraint landmarks_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.map_decorators add constraint map_decorators_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.map_decorators add constraint map_decorators_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
alter table only public.members add constraint members_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.members add constraint members_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table only public.phases add constraint phases_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.phases add constraint phases_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
alter table only public.project_documents add constraint project_documents_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.project_documents add constraint project_documents_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
alter table only public.project_members add constraint project_members_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES public.members(id) ON DELETE SET NULL;
alter table only public.project_members add constraint project_members_member_id_fkey FOREIGN KEY (member_id) REFERENCES public.members(id) ON DELETE CASCADE;
alter table only public.project_members add constraint project_members_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
alter table only public.projects add constraint projects_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.saas_leads add constraint saas_leads_converted_company_id_fkey FOREIGN KEY (converted_company_id) REFERENCES public.companies(id) ON DELETE SET NULL;
alter table only public.unit_documents add constraint unit_documents_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.unit_documents add constraint unit_documents_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE CASCADE;
alter table only public.unit_images add constraint unit_images_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.unit_images add constraint unit_images_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE CASCADE;
alter table only public.unit_landlords add constraint unit_landlords_landlord_id_fkey FOREIGN KEY (landlord_id) REFERENCES public.landlords(id) ON DELETE CASCADE;
alter table only public.unit_landlords add constraint unit_landlords_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE CASCADE;
alter table only public.unit_shapes add constraint unit_shapes_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.unit_shapes add constraint unit_shapes_floor_id_fkey FOREIGN KEY (floor_id) REFERENCES public.floors(id) ON DELETE CASCADE;
alter table only public.unit_shapes add constraint unit_shapes_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE CASCADE;
alter table only public.units add constraint units_building_id_fkey FOREIGN KEY (building_id) REFERENCES public.buildings(id) ON DELETE CASCADE;
alter table only public.units add constraint units_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
alter table only public.units add constraint units_floor_id_fkey FOREIGN KEY (floor_id) REFERENCES public.floors(id) ON DELETE CASCADE;
alter table only public.units add constraint units_phase_id_fkey FOREIGN KEY (phase_id) REFERENCES public.phases(id) ON DELETE SET NULL;
alter table only public.units add constraint units_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
alter table only public.units add constraint units_status_changed_by_fkey FOREIGN KEY (status_changed_by) REFERENCES public.members(id) ON DELETE SET NULL;

-- ── 07. Indexes (53) ────────────────────

CREATE INDEX callback_leads_company_id_idx ON archive.callback_leads USING btree (company_id);
CREATE INDEX idx_plot_charges_plot_id ON archive.plot_charges USING btree (plot_id);
CREATE INDEX idx_plot_documents_plot_id ON archive.plot_documents USING btree (plot_id);
CREATE INDEX idx_plot_images_plot_id ON archive.plot_images USING btree (plot_id);
CREATE INDEX idx_plots_status ON archive.plots USING btree (status);
CREATE INDEX idx_projects_published ON archive.projects USING btree (is_published);
CREATE INDEX idx_projects_slug ON archive.projects USING btree (slug);
CREATE INDEX landlords_company_idx ON archive.landlords USING btree (company_id);
CREATE INDEX landmarks_company_id_idx ON archive.landmarks USING btree (company_id);
CREATE INDEX map_decorators_project_id_idx ON archive.map_decorators USING btree (project_id);
CREATE INDEX plot_landlords_landlord_idx ON archive.plot_landlords USING btree (landlord_id);
CREATE INDEX plots_project_id_idx ON archive.plots USING btree (project_id);
CREATE INDEX project_documents_project_id_idx ON archive.project_documents USING btree (project_id, category, display_order);
CREATE INDEX projects_company_id_idx ON archive.projects USING btree (company_id);
CREATE INDEX site_visit_bookings_company_id_idx ON archive.site_visit_bookings USING btree (company_id);
CREATE INDEX submission_events_created_idx ON archive.submission_events USING btree (created_at);
CREATE INDEX submission_events_device_idx ON archive.submission_events USING btree (device_id, created_at);
CREATE INDEX submission_events_ip_idx ON archive.submission_events USING btree (ip_hash, created_at);
CREATE INDEX submission_events_phone_idx ON archive.submission_events USING btree (phone, created_at);
CREATE INDEX activity_log_company_idx ON public.activity_log USING btree (company_id, created_at DESC);
CREATE INDEX activity_log_entity_idx ON public.activity_log USING btree (entity_type, entity_id);
CREATE INDEX blocks_project_idx ON public.blocks USING btree (project_id);
CREATE INDEX buildings_block_idx ON public.buildings USING btree (block_id) WHERE (block_id IS NOT NULL);
CREATE INDEX buildings_phase_idx ON public.buildings USING btree (phase_id);
CREATE INDEX buildings_project_idx ON public.buildings USING btree (project_id);
CREATE INDEX charge_overrides_unit_idx ON public.charge_overrides USING btree (unit_id);
CREATE INDEX charge_templates_project_idx ON public.charge_templates USING btree (project_id);
CREATE INDEX enquiries_company_idx ON public.enquiries USING btree (company_id, created_at DESC);
CREATE INDEX enquiries_project_idx ON public.enquiries USING btree (project_id);
CREATE INDEX floors_project_idx ON public.floors USING btree (project_id);
CREATE INDEX health_runs_ran_idx ON public.health_runs USING btree (ran_at DESC);
CREATE INDEX job_runs_job_idx ON public.job_runs USING btree (job, started_at DESC);
CREATE INDEX landmarks_company_idx ON public.landmarks USING btree (company_id);
CREATE INDEX map_decorators_project_idx ON public.map_decorators USING btree (project_id);
CREATE INDEX members_company_idx ON public.members USING btree (company_id) WHERE (company_id IS NOT NULL);
CREATE INDEX phases_project_idx ON public.phases USING btree (project_id, display_order);
CREATE INDEX project_documents_project_idx ON public.project_documents USING btree (project_id);
CREATE INDEX project_members_member_idx ON public.project_members USING btree (member_id);
CREATE INDEX projects_company_idx ON public.projects USING btree (company_id);
CREATE INDEX ru_turns_created_idx ON public.ru_turns USING btree (created_at DESC);
CREATE INDEX ru_turns_user_idx ON public.ru_turns USING btree (user_id, created_at DESC);
CREATE INDEX saas_leads_created_idx ON public.saas_leads USING btree (created_at DESC);
CREATE INDEX saas_leads_status_idx ON public.saas_leads USING btree (status, created_at DESC);
CREATE INDEX submission_events_created_idx ON public.submission_events USING btree (created_at DESC);
CREATE INDEX unit_documents_unit_idx ON public.unit_documents USING btree (unit_id);
CREATE INDEX unit_images_unit_idx ON public.unit_images USING btree (unit_id);
CREATE INDEX unit_shapes_floor_idx ON public.unit_shapes USING btree (floor_id);
CREATE UNIQUE INDEX unit_shapes_one_primary_idx ON public.unit_shapes USING btree (unit_id) WHERE is_primary;
CREATE INDEX units_building_idx ON public.units USING btree (building_id) WHERE (building_id IS NOT NULL);
CREATE INDEX units_floor_idx ON public.units USING btree (floor_id) WHERE (floor_id IS NOT NULL);
CREATE INDEX units_phase_idx ON public.units USING btree (phase_id);
CREATE INDEX units_project_idx ON public.units USING btree (project_id);
CREATE INDEX units_status_idx ON public.units USING btree (project_id, status);

-- ── 08. Views (1) ────────────────────

create view public.admins with (security_invoker=true) as
 SELECT id,
    email,
    full_name,
    is_active,
    created_at,
    otp_bypass,
    company_id
   FROM archive.admins;

-- ── 09. Triggers (37) ────────────────────

CREATE TRIGGER companies_touch_updated BEFORE UPDATE ON archive.companies FOR EACH ROW EXECUTE FUNCTION archive_private.touch_updated_at();
CREATE TRIGGER company_subscriptions_bookkeeping BEFORE INSERT OR UPDATE ON archive.company_subscriptions FOR EACH ROW EXECUTE FUNCTION archive.subscription_status_bookkeeping();
CREATE TRIGGER company_subscriptions_touch_updated BEFORE UPDATE ON archive.company_subscriptions FOR EACH ROW EXECUTE FUNCTION archive_private.touch_updated_at();
CREATE TRIGGER plot_landlords_company_check BEFORE INSERT OR UPDATE ON archive.plot_landlords FOR EACH ROW EXECUTE FUNCTION archive_private.enforce_plot_landlord_company();
CREATE TRIGGER plots_status_changed BEFORE UPDATE ON archive.plots FOR EACH ROW EXECUTE FUNCTION archive.update_status_changed_at();
CREATE TRIGGER plots_updated_at BEFORE UPDATE ON archive.plots FOR EACH ROW EXECUTE FUNCTION archive.update_updated_at();
CREATE TRIGGER projects_enforce_publish_allowance BEFORE INSERT OR UPDATE OF is_published ON archive.projects FOR EACH ROW EXECUTE FUNCTION archive.enforce_publish_allowance();
CREATE TRIGGER projects_set_company BEFORE INSERT ON archive.projects FOR EACH ROW EXECUTE FUNCTION archive_private.set_project_company();
CREATE TRIGGER blocks_company BEFORE INSERT OR UPDATE ON public.blocks FOR EACH ROW EXECUTE FUNCTION private.inherit_company_from_project();
CREATE TRIGGER blocks_touch BEFORE UPDATE ON public.blocks FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER buildings_company BEFORE INSERT OR UPDATE ON public.buildings FOR EACH ROW EXECUTE FUNCTION private.inherit_company_from_project();
CREATE TRIGGER buildings_touch BEFORE UPDATE ON public.buildings FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER charge_overrides_after_write AFTER INSERT OR DELETE OR UPDATE ON public.charge_overrides FOR EACH ROW EXECUTE FUNCTION private.charge_overrides_after_write();
CREATE TRIGGER charge_overrides_company BEFORE INSERT OR UPDATE ON public.charge_overrides FOR EACH ROW EXECUTE FUNCTION private.inherit_company_from_unit();
CREATE TRIGGER charge_overrides_touch BEFORE UPDATE ON public.charge_overrides FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER charge_templates_after_write AFTER INSERT OR DELETE OR UPDATE ON public.charge_templates FOR EACH ROW EXECUTE FUNCTION private.charge_templates_after_write();
CREATE TRIGGER charge_templates_company BEFORE INSERT OR UPDATE ON public.charge_templates FOR EACH ROW EXECUTE FUNCTION private.inherit_company_from_project();
CREATE TRIGGER charge_templates_touch BEFORE UPDATE ON public.charge_templates FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER companies_touch BEFORE UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER company_subscriptions_touch BEFORE UPDATE ON public.company_subscriptions FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER floors_company BEFORE INSERT OR UPDATE ON public.floors FOR EACH ROW EXECUTE FUNCTION private.inherit_company_from_project();
CREATE TRIGGER floors_touch BEFORE UPDATE ON public.floors FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER map_decorators_company BEFORE INSERT OR UPDATE ON public.map_decorators FOR EACH ROW EXECUTE FUNCTION private.inherit_company_from_project();
CREATE TRIGGER members_enforce_limit BEFORE INSERT OR UPDATE OF is_active, company_id ON public.members FOR EACH ROW EXECUTE FUNCTION private.enforce_member_limit();
CREATE TRIGGER members_touch BEFORE UPDATE ON public.members FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER phases_touch BEFORE UPDATE ON public.phases FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER project_documents_company BEFORE INSERT OR UPDATE ON public.project_documents FOR EACH ROW EXECUTE FUNCTION private.inherit_company_from_project();
CREATE TRIGGER projects_after_price_change AFTER UPDATE OF base_rate_per_sqft, floor_rise_per_sqft, floor_rise_from_level ON public.projects FOR EACH ROW WHEN (((new.base_rate_per_sqft IS DISTINCT FROM old.base_rate_per_sqft) OR (new.floor_rise_per_sqft IS DISTINCT FROM old.floor_rise_per_sqft) OR (new.floor_rise_from_level IS DISTINCT FROM old.floor_rise_from_level))) EXECUTE FUNCTION private.projects_after_price_change();
CREATE TRIGGER projects_enforce_limit BEFORE INSERT OR UPDATE OF is_published, company_id, kind ON public.projects FOR EACH ROW EXECUTE FUNCTION private.enforce_project_limit();
CREATE TRIGGER projects_touch BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER unit_documents_company BEFORE INSERT OR UPDATE ON public.unit_documents FOR EACH ROW EXECUTE FUNCTION private.inherit_company_from_unit();
CREATE TRIGGER unit_images_company BEFORE INSERT OR UPDATE ON public.unit_images FOR EACH ROW EXECUTE FUNCTION private.inherit_company_from_unit();
CREATE TRIGGER unit_shapes_company BEFORE INSERT OR UPDATE ON public.unit_shapes FOR EACH ROW EXECUTE FUNCTION private.inherit_company_from_unit();
CREATE TRIGGER unit_shapes_touch BEFORE UPDATE ON public.unit_shapes FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER units_after_write AFTER INSERT OR UPDATE ON public.units FOR EACH ROW EXECUTE FUNCTION private.units_after_write();
CREATE TRIGGER units_before_write BEFORE INSERT OR UPDATE ON public.units FOR EACH ROW EXECUTE FUNCTION private.units_before_write();
CREATE TRIGGER units_guard_viewer BEFORE UPDATE ON public.units FOR EACH ROW EXECUTE FUNCTION private.units_guard_viewer();

-- ── 10. Row-level security switches (46) ────────────────────

alter table archive.admins enable row level security;
alter table archive.callback_leads enable row level security;
alter table archive.companies enable row level security;
alter table archive.company_settings enable row level security;
alter table archive.company_subscriptions enable row level security;
alter table archive.landlords enable row level security;
alter table archive.landmarks enable row level security;
alter table archive.map_decorators enable row level security;
alter table archive.plot_charges enable row level security;
alter table archive.plot_documents enable row level security;
alter table archive.plot_images enable row level security;
alter table archive.plot_landlords enable row level security;
alter table archive.plots enable row level security;
alter table archive.project_documents enable row level security;
alter table archive.projects enable row level security;
alter table archive.saas_leads enable row level security;
alter table archive.site_visit_bookings enable row level security;
alter table archive.submission_events enable row level security;
alter table archive.subscription_notices enable row level security;
alter table public.activity_log enable row level security;
alter table public.blocks enable row level security;
alter table public.buildings enable row level security;
alter table public.charge_overrides enable row level security;
alter table public.charge_templates enable row level security;
alter table public.companies enable row level security;
alter table public.company_subscriptions enable row level security;
alter table public.enquiries enable row level security;
alter table public.floors enable row level security;
alter table public.health_runs enable row level security;
alter table public.job_runs enable row level security;
alter table public.landlords enable row level security;
alter table public.landmarks enable row level security;
alter table public.map_decorators enable row level security;
alter table public.members enable row level security;
alter table public.phases enable row level security;
alter table public.project_documents enable row level security;
alter table public.project_members enable row level security;
alter table public.projects enable row level security;
alter table public.ru_turns enable row level security;
alter table public.saas_leads enable row level security;
alter table public.submission_events enable row level security;
alter table public.unit_documents enable row level security;
alter table public.unit_images enable row level security;
alter table public.unit_landlords enable row level security;
alter table public.unit_shapes enable row level security;
alter table public.units enable row level security;

-- ── 11. Policies (app schemas + storage.objects) (101) ────────────────────

create policy admins_self_select on archive.admins as permissive for select to authenticated
  using ((auth.uid() = id));
create policy callback_leads_admin_all on archive.callback_leads as permissive for all to authenticated
  using (archive_private.admin_has_company_access(company_id))
  with check (archive_private.admin_has_company_access(company_id));
create policy companies_admin_delete on archive.companies as permissive for delete to authenticated
  using (archive_private.is_super_admin());
create policy companies_admin_insert on archive.companies as permissive for insert to authenticated
  with check (archive_private.is_super_admin());
create policy companies_admin_update on archive.companies as permissive for update to authenticated
  using (archive_private.admin_has_company_access(id))
  with check (archive_private.admin_has_company_access(id));
create policy companies_public_select on archive.companies as permissive for select to anon, authenticated
  using (true);
create policy company_settings_admin_all on archive.company_settings as permissive for all to authenticated
  using (archive_private.is_admin())
  with check (archive_private.is_admin());
create policy company_settings_public_select on archive.company_settings as permissive for select to anon, authenticated
  using (true);
create policy company_subscriptions_read on archive.company_subscriptions as permissive for select to authenticated
  using (archive_private.admin_has_company_access(company_id));
create policy company_subscriptions_super_write on archive.company_subscriptions as permissive for all to authenticated
  using (archive_private.is_super_admin())
  with check (archive_private.is_super_admin());
create policy landlords_admin_all on archive.landlords as permissive for all to authenticated
  using (archive_private.admin_has_company_access(company_id))
  with check (archive_private.admin_has_company_access(company_id));
create policy landmarks_admin_all on archive.landmarks as permissive for all to authenticated
  using (archive_private.admin_has_company_access(company_id))
  with check (archive_private.admin_has_company_access(company_id));
create policy landmarks_public_select on archive.landmarks as permissive for select to anon, authenticated
  using (true);
create policy map_decorators_admin_all on archive.map_decorators as permissive for all to authenticated
  using (archive_private.admin_can_access_project(project_id))
  with check (archive_private.admin_can_access_project(project_id));
create policy map_decorators_public_select on archive.map_decorators as permissive for select to anon, authenticated
  using (true);
create policy plot_charges_admin_all on archive.plot_charges as permissive for all to authenticated
  using (archive_private.admin_can_access_plot(plot_id))
  with check (archive_private.admin_can_access_plot(plot_id));
create policy plot_charges_public_select on archive.plot_charges as permissive for select to anon, authenticated
  using (true);
create policy plot_documents_admin_all on archive.plot_documents as permissive for all to authenticated
  using (archive_private.admin_can_access_plot(plot_id))
  with check (archive_private.admin_can_access_plot(plot_id));
create policy plot_documents_public_select on archive.plot_documents as permissive for select to anon, authenticated
  using (true);
create policy plot_images_admin_all on archive.plot_images as permissive for all to authenticated
  using (archive_private.admin_can_access_plot(plot_id))
  with check (archive_private.admin_can_access_plot(plot_id));
create policy plot_images_public_select on archive.plot_images as permissive for select to anon, authenticated
  using (true);
create policy plot_landlords_admin_all on archive.plot_landlords as permissive for all to authenticated
  using (archive_private.admin_can_access_plot(plot_id))
  with check (archive_private.admin_can_access_plot(plot_id));
create policy plots_admin_all on archive.plots as permissive for all to authenticated
  using (archive_private.admin_can_access_project(project_id))
  with check (archive_private.admin_can_access_project(project_id));
create policy plots_public_select on archive.plots as permissive for select to anon, authenticated
  using (true);
create policy project_documents_admin_all on archive.project_documents as permissive for all to authenticated
  using (archive_private.admin_can_access_project(project_id))
  with check (archive_private.admin_can_access_project(project_id));
create policy project_documents_public_select on archive.project_documents as permissive for select to anon, authenticated
  using (true);
create policy projects_admin_all on archive.projects as permissive for all to authenticated
  using (archive_private.admin_has_company_access(company_id))
  with check (archive_private.admin_has_company_access(company_id));
create policy projects_public_select on archive.projects as permissive for select to anon, authenticated
  using ((is_published = true));
create policy saas_leads_super_all on archive.saas_leads as permissive for all to authenticated
  using ((EXISTS ( SELECT 1
   FROM archive.admins a
  WHERE ((a.id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (a.company_id IS NULL)))))
  with check ((EXISTS ( SELECT 1
   FROM archive.admins a
  WHERE ((a.id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (a.company_id IS NULL)))));
create policy site_visit_bookings_admin_all on archive.site_visit_bookings as permissive for all to authenticated
  using (archive_private.admin_has_company_access(company_id))
  with check (archive_private.admin_has_company_access(company_id));
create policy activity_log_read on public.activity_log as permissive for select to authenticated
  using ((private.is_staff() OR (company_id = private.member_company())));
create policy blocks_anon_read on public.blocks as permissive for select to anon
  using (public.project_is_public(project_id));
create policy blocks_editor_all on public.blocks as permissive for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));
create policy blocks_member_read on public.blocks as permissive for select to authenticated
  using (private.can_read_project(project_id));
create policy buildings_anon_read on public.buildings as permissive for select to anon
  using (public.project_is_public(project_id));
create policy buildings_editor_all on public.buildings as permissive for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));
create policy buildings_member_read on public.buildings as permissive for select to authenticated
  using (private.can_read_project(project_id));
create policy charge_overrides_anon_read on public.charge_overrides as permissive for select to anon
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = charge_overrides.unit_id) AND public.project_is_public(u.project_id)))));
create policy charge_overrides_editor_all on public.charge_overrides as permissive for all to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = charge_overrides.unit_id) AND private.can_write_project(u.project_id)))))
  with check ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = charge_overrides.unit_id) AND private.can_write_project(u.project_id)))));
create policy charge_overrides_member_read on public.charge_overrides as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = charge_overrides.unit_id) AND private.can_read_project(u.project_id)))));
create policy charge_templates_anon_read on public.charge_templates as permissive for select to anon
  using (public.project_is_public(project_id));
create policy charge_templates_editor_all on public.charge_templates as permissive for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));
create policy charge_templates_member_read on public.charge_templates as permissive for select to authenticated
  using (private.can_read_project(project_id));
create policy companies_anon_read on public.companies as permissive for select to anon
  using (true);
create policy companies_member_read on public.companies as permissive for select to authenticated
  using ((private.is_staff() OR (id = private.member_company())));
create policy companies_owner_write on public.companies as permissive for update to authenticated
  using ((private.is_staff() OR private.is_owner_of(id)))
  with check ((private.is_staff() OR private.is_owner_of(id)));
create policy companies_staff_all on public.companies as permissive for all to authenticated
  using (private.is_staff())
  with check (private.is_staff());
create policy subs_read on public.company_subscriptions as permissive for select to authenticated
  using ((private.is_staff() OR (company_id = private.member_company())));
create policy subs_staff_all on public.company_subscriptions as permissive for all to authenticated
  using (private.is_staff())
  with check (private.is_staff());
create policy enquiries_member_read on public.enquiries as permissive for select to authenticated
  using ((private.is_staff() OR ((project_id IS NOT NULL) AND private.can_read_project(project_id)) OR ((project_id IS NULL) AND (company_id = private.member_company()))));
create policy enquiries_member_update on public.enquiries as permissive for update to authenticated
  using ((private.is_staff() OR (company_id = private.member_company())))
  with check ((private.is_staff() OR (company_id = private.member_company())));
create policy floors_anon_read on public.floors as permissive for select to anon
  using (public.project_is_public(project_id));
create policy floors_editor_all on public.floors as permissive for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));
create policy floors_member_read on public.floors as permissive for select to authenticated
  using (private.can_read_project(project_id));
create policy landlords_member_all on public.landlords as permissive for all to authenticated
  using ((private.is_staff() OR private.is_owner_of(company_id)))
  with check ((private.is_staff() OR private.is_owner_of(company_id)));
create policy landlords_member_read on public.landlords as permissive for select to authenticated
  using ((private.is_staff() OR (company_id = private.member_company())));
create policy landmarks_anon_read on public.landmarks as permissive for select to anon
  using (public.company_is_active(company_id));
create policy landmarks_member_read on public.landmarks as permissive for select to authenticated
  using ((private.is_staff() OR (company_id = private.member_company())));
create policy landmarks_owner_all on public.landmarks as permissive for all to authenticated
  using ((private.is_staff() OR private.is_owner_of(company_id)))
  with check ((private.is_staff() OR private.is_owner_of(company_id)));
create policy map_decorators_anon_read on public.map_decorators as permissive for select to anon
  using (public.project_is_public(project_id));
create policy map_decorators_editor_all on public.map_decorators as permissive for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));
create policy map_decorators_member_read on public.map_decorators as permissive for select to authenticated
  using (private.can_read_project(project_id));
create policy members_company_read on public.members as permissive for select to authenticated
  using ((private.is_staff() OR (company_id = private.member_company())));
create policy members_owner_manage on public.members as permissive for all to authenticated
  using ((private.is_staff() OR private.is_owner_of(company_id)))
  with check ((private.is_staff() OR private.is_owner_of(company_id)));
create policy members_self_read on public.members as permissive for select to authenticated
  using ((id = auth.uid()));
create policy phases_anon_read on public.phases as permissive for select to anon
  using (public.project_is_public(project_id));
create policy phases_editor_all on public.phases as permissive for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));
create policy phases_member_read on public.phases as permissive for select to authenticated
  using ((private.is_staff() OR (company_id = private.member_company())));
create policy project_documents_anon_read on public.project_documents as permissive for select to anon
  using (public.project_is_public(project_id));
create policy project_documents_editor_all on public.project_documents as permissive for all to authenticated
  using (private.can_write_project(project_id))
  with check (private.can_write_project(project_id));
create policy project_documents_member_read on public.project_documents as permissive for select to authenticated
  using (private.can_read_project(project_id));
create policy project_members_admin_all on public.project_members as permissive for all to authenticated
  using (private.can_admin_project(project_id))
  with check (private.can_admin_project(project_id));
create policy project_members_read on public.project_members as permissive for select to authenticated
  using (((member_id = auth.uid()) OR private.can_read_project(project_id)));
create policy projects_anon_read on public.projects as permissive for select to anon
  using ((is_published AND public.company_is_active(company_id)));
create policy projects_editor_update on public.projects as permissive for update to authenticated
  using ((private.is_staff() OR private.is_owner_of(company_id) OR private.can_write_project(id)))
  with check ((private.is_staff() OR private.is_owner_of(company_id) OR private.can_write_project(id)));
create policy projects_member_read on public.projects as permissive for select to authenticated
  using ((private.is_staff() OR private.is_owner_of(company_id) OR private.can_read_project(id)));
create policy projects_owner_delete on public.projects as permissive for delete to authenticated
  using ((private.is_staff() OR private.is_owner_of(company_id)));
create policy projects_owner_insert on public.projects as permissive for insert to authenticated
  with check ((private.is_staff() OR private.is_owner_of(company_id)));
create policy saas_leads_staff_all on public.saas_leads as permissive for all to authenticated
  using (private.is_staff())
  with check (private.is_staff());
create policy unit_documents_anon_read on public.unit_documents as permissive for select to anon
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_documents.unit_id) AND public.project_is_public(u.project_id)))));
create policy unit_documents_member_all on public.unit_documents as permissive for all to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_documents.unit_id) AND private.can_write_project(u.project_id)))))
  with check ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_documents.unit_id) AND private.can_write_project(u.project_id)))));
create policy unit_documents_member_read on public.unit_documents as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_documents.unit_id) AND private.can_read_project(u.project_id)))));
create policy unit_images_anon_read on public.unit_images as permissive for select to anon
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_images.unit_id) AND public.project_is_public(u.project_id)))));
create policy unit_images_member_all on public.unit_images as permissive for all to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_images.unit_id) AND private.can_write_project(u.project_id)))))
  with check ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_images.unit_id) AND private.can_write_project(u.project_id)))));
create policy unit_images_member_read on public.unit_images as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_images.unit_id) AND private.can_read_project(u.project_id)))));
create policy unit_landlords_member_all on public.unit_landlords as permissive for all to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_landlords.unit_id) AND private.can_write_project(u.project_id)))))
  with check ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_landlords.unit_id) AND private.can_write_project(u.project_id)))));
create policy unit_landlords_member_read on public.unit_landlords as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_landlords.unit_id) AND private.can_read_project(u.project_id)))));
create policy unit_shapes_anon_read on public.unit_shapes as permissive for select to anon
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_shapes.unit_id) AND public.project_is_public(u.project_id)))));
create policy unit_shapes_member_all on public.unit_shapes as permissive for all to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_shapes.unit_id) AND private.can_write_project(u.project_id)))))
  with check ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_shapes.unit_id) AND private.can_write_project(u.project_id)))));
create policy unit_shapes_member_read on public.unit_shapes as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.units u
  WHERE ((u.id = unit_shapes.unit_id) AND private.can_read_project(u.project_id)))));
create policy units_anon_read on public.units as permissive for select to anon
  using (public.project_is_public(project_id));
create policy units_editor_delete on public.units as permissive for delete to authenticated
  using (private.can_write_project(project_id));
create policy units_editor_write on public.units as permissive for insert to authenticated
  with check (private.can_write_project(project_id));
create policy units_member_read on public.units as permissive for select to authenticated
  using (private.can_read_project(project_id));
create policy units_viewer_update on public.units as permissive for update to authenticated
  using (private.can_set_status(project_id))
  with check (private.can_set_status(project_id));
create policy public_buckets_anon_read on storage.objects as permissive for select to anon
  using ((bucket_id = ANY (ARRAY['plot-gallery'::text, 'plot-360'::text, 'brochures'::text, 'thumbnails'::text])));
create policy storage_v2_anon_read on storage.objects as permissive for select to anon
  using ((bucket_id = ANY (ARRAY['site-plans'::text, 'floor-plans'::text, 'media'::text])));
create policy storage_v2_member_delete on storage.objects as permissive for delete to authenticated
  using (((bucket_id = ANY (ARRAY['site-plans'::text, 'floor-plans'::text, 'media'::text, 'documents'::text])) AND (private.is_staff() OR ((storage.foldername(name))[1] = (private.member_company())::text))));
create policy storage_v2_member_insert on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = ANY (ARRAY['site-plans'::text, 'floor-plans'::text, 'media'::text, 'documents'::text])) AND (private.is_staff() OR ((storage.foldername(name))[1] = (private.member_company())::text))));
create policy storage_v2_member_select on storage.objects as permissive for select to authenticated
  using (((bucket_id = ANY (ARRAY['site-plans'::text, 'floor-plans'::text, 'media'::text, 'documents'::text])) AND (private.is_staff() OR ((storage.foldername(name))[1] = (private.member_company())::text))));
create policy storage_v2_member_update on storage.objects as permissive for update to authenticated
  using (((bucket_id = ANY (ARRAY['site-plans'::text, 'floor-plans'::text, 'media'::text, 'documents'::text])) AND (private.is_staff() OR ((storage.foldername(name))[1] = (private.member_company())::text))))
  with check (((bucket_id = ANY (ARRAY['site-plans'::text, 'floor-plans'::text, 'media'::text, 'documents'::text])) AND (private.is_staff() OR ((storage.foldername(name))[1] = (private.member_company())::text))));

-- ── 12. Privileges (exact; defaults revoked first) (97) ────────────────────

revoke all on schema archive from public, anon, authenticated, service_role; grant usage on schema archive to anon; grant usage on schema archive to authenticated; grant usage on schema archive to service_role;
revoke all on schema archive_private from public, anon, authenticated, service_role; grant usage on schema archive_private to service_role;
revoke all on schema private from public, anon, authenticated, service_role; grant usage on schema private to authenticated; grant usage on schema private to service_role;
revoke all on schema public from public, anon, authenticated, service_role; grant usage on schema public to anon; grant usage on schema public to authenticated; grant usage on schema public to public; grant usage on schema public to service_role;
revoke all on table archive.admins from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.admins to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.admins to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.admins to service_role;
revoke all on table archive.callback_leads from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.callback_leads to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.callback_leads to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.callback_leads to service_role;
revoke all on table archive.companies from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.companies to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.companies to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.companies to service_role;
revoke all on table archive.company_settings from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.company_settings to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.company_settings to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.company_settings to service_role;
revoke all on table archive.company_subscriptions from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.company_subscriptions to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.company_subscriptions to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.company_subscriptions to service_role;
revoke all on table archive.landlords from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.landlords to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.landlords to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.landlords to service_role;
revoke all on table archive.landmarks from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.landmarks to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.landmarks to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.landmarks to service_role;
revoke all on table archive.map_decorators from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.map_decorators to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.map_decorators to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.map_decorators to service_role;
revoke all on table archive.plot_charges from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_charges to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_charges to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_charges to service_role;
revoke all on table archive.plot_documents from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_documents to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_documents to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_documents to service_role;
revoke all on table archive.plot_images from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_images to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_images to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_images to service_role;
revoke all on table archive.plot_landlords from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_landlords to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_landlords to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plot_landlords to service_role;
revoke all on table archive.plots from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plots to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plots to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.plots to service_role;
revoke all on table archive.project_documents from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.project_documents to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.project_documents to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.project_documents to service_role;
revoke all on table archive.projects from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.projects to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.projects to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.projects to service_role;
revoke all on table archive.saas_leads from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.saas_leads to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.saas_leads to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.saas_leads to service_role;
revoke all on table archive.site_visit_bookings from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.site_visit_bookings to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.site_visit_bookings to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.site_visit_bookings to service_role;
revoke all on table archive.submission_events from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.submission_events to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.submission_events to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.submission_events to service_role;
revoke all on table archive.subscription_notices from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.subscription_notices to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.subscription_notices to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table archive.subscription_notices to service_role;
revoke all on table public.activity_log from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.activity_log to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.activity_log to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.activity_log to service_role;
revoke all on table public.admins from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.admins to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.admins to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.admins to service_role;
revoke all on table public.blocks from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.blocks to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.blocks to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.blocks to service_role;
revoke all on table public.buildings from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.buildings to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.buildings to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.buildings to service_role;
revoke all on table public.charge_overrides from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.charge_overrides to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.charge_overrides to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.charge_overrides to service_role;
revoke all on table public.charge_templates from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.charge_templates to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.charge_templates to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.charge_templates to service_role;
revoke all on table public.companies from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.companies to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.companies to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.companies to service_role;
revoke all on table public.company_subscriptions from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.company_subscriptions to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.company_subscriptions to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.company_subscriptions to service_role;
revoke all on table public.enquiries from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.enquiries to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.enquiries to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.enquiries to service_role;
revoke all on table public.floors from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.floors to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.floors to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.floors to service_role;
revoke all on table public.health_runs from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.health_runs to service_role;
revoke all on table public.job_runs from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.job_runs to service_role;
revoke all on table public.landlords from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.landlords to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.landlords to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.landlords to service_role;
revoke all on table public.landmarks from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.landmarks to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.landmarks to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.landmarks to service_role;
revoke all on table public.map_decorators from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.map_decorators to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.map_decorators to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.map_decorators to service_role;
revoke all on table public.members from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.members to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.members to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.members to service_role;
revoke all on table public.phases from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.phases to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.phases to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.phases to service_role;
revoke all on table public.project_documents from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.project_documents to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.project_documents to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.project_documents to service_role;
revoke all on table public.project_members from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.project_members to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.project_members to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.project_members to service_role;
revoke all on table public.projects from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.projects to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.projects to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.projects to service_role;
revoke all on table public.ru_turns from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.ru_turns to service_role;
revoke all on table public.saas_leads from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.saas_leads to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.saas_leads to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.saas_leads to service_role;
revoke all on table public.submission_events from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.submission_events to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.submission_events to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.submission_events to service_role;
revoke all on table public.unit_documents from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_documents to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_documents to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_documents to service_role;
revoke all on table public.unit_images from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_images to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_images to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_images to service_role;
revoke all on table public.unit_landlords from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_landlords to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_landlords to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_landlords to service_role;
revoke all on table public.unit_shapes from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_shapes to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_shapes to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.unit_shapes to service_role;
revoke all on table public.units from public, anon, authenticated, service_role; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.units to anon; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.units to authenticated; grant delete, insert, maintain, references, select, trigger, truncate, update on table public.units to service_role;
revoke all on function archive.check_submission_quota(p_kind text, p_ip_hash text, p_device_id text, p_phone text) from public, anon, authenticated, service_role; grant execute on function archive.check_submission_quota(p_kind text, p_ip_hash text, p_device_id text, p_phone text) to service_role;
revoke all on function archive.company_is_active(target uuid) from public, anon, authenticated, service_role; grant execute on function archive.company_is_active(target uuid) to anon; grant execute on function archive.company_is_active(target uuid) to authenticated; grant execute on function archive.company_is_active(target uuid) to public; grant execute on function archive.company_is_active(target uuid) to service_role;
revoke all on function archive.enforce_publish_allowance() from public, anon, authenticated, service_role; grant execute on function archive.enforce_publish_allowance() to service_role;
revoke all on function archive.rls_auto_enable() from public, anon, authenticated, service_role; grant execute on function archive.rls_auto_enable() to service_role;
revoke all on function archive.run_subscription_lifecycle(grace_days integer, buffer_days integer) from public, anon, authenticated, service_role; grant execute on function archive.run_subscription_lifecycle(grace_days integer, buffer_days integer) to service_role;
revoke all on function archive.subscription_status_bookkeeping() from public, anon, authenticated, service_role; grant execute on function archive.subscription_status_bookkeeping() to service_role;
revoke all on function archive.update_status_changed_at() from public, anon, authenticated, service_role; grant execute on function archive.update_status_changed_at() to service_role;
revoke all on function archive.update_updated_at() from public, anon, authenticated, service_role; grant execute on function archive.update_updated_at() to service_role;
revoke all on function archive_private.admin_can_access_plot(target_plot uuid) from public, anon, authenticated, service_role; grant execute on function archive_private.admin_can_access_plot(target_plot uuid) to public;
revoke all on function archive_private.admin_can_access_project(target_project uuid) from public, anon, authenticated, service_role; grant execute on function archive_private.admin_can_access_project(target_project uuid) to public;
revoke all on function archive_private.admin_has_company_access(target_company uuid) from public, anon, authenticated, service_role; grant execute on function archive_private.admin_has_company_access(target_company uuid) to public;
revoke all on function archive_private.enforce_plot_landlord_company() from public, anon, authenticated, service_role; grant execute on function archive_private.enforce_plot_landlord_company() to public;
revoke all on function archive_private.is_admin() from public, anon, authenticated, service_role; grant execute on function archive_private.is_admin() to authenticated; grant execute on function archive_private.is_admin() to service_role;
revoke all on function archive_private.is_super_admin() from public, anon, authenticated, service_role; grant execute on function archive_private.is_super_admin() to public;
revoke all on function archive_private.set_project_company() from public, anon, authenticated, service_role; grant execute on function archive_private.set_project_company() to public;
revoke all on function archive_private.touch_updated_at() from public, anon, authenticated, service_role; grant execute on function archive_private.touch_updated_at() to public;
revoke all on function private.can_admin_project(p_project uuid) from public, anon, authenticated, service_role; grant execute on function private.can_admin_project(p_project uuid) to authenticated; grant execute on function private.can_admin_project(p_project uuid) to public;
revoke all on function private.can_read_project(p_project uuid) from public, anon, authenticated, service_role; grant execute on function private.can_read_project(p_project uuid) to authenticated; grant execute on function private.can_read_project(p_project uuid) to public;
revoke all on function private.can_set_status(p_project uuid) from public, anon, authenticated, service_role; grant execute on function private.can_set_status(p_project uuid) to authenticated; grant execute on function private.can_set_status(p_project uuid) to public;
revoke all on function private.can_write_project(p_project uuid) from public, anon, authenticated, service_role; grant execute on function private.can_write_project(p_project uuid) to authenticated; grant execute on function private.can_write_project(p_project uuid) to public;
revoke all on function private.charge_overrides_after_write() from public, anon, authenticated, service_role; grant execute on function private.charge_overrides_after_write() to authenticated; grant execute on function private.charge_overrides_after_write() to public;
revoke all on function private.charge_templates_after_write() from public, anon, authenticated, service_role; grant execute on function private.charge_templates_after_write() to authenticated; grant execute on function private.charge_templates_after_write() to public;
revoke all on function private.compose_identifier(p_project_id uuid, p_building_id uuid, p_floor_id uuid, p_number text) from public, anon, authenticated, service_role; grant execute on function private.compose_identifier(p_project_id uuid, p_building_id uuid, p_floor_id uuid, p_number text) to authenticated; grant execute on function private.compose_identifier(p_project_id uuid, p_building_id uuid, p_floor_id uuid, p_number text) to public;
revoke all on function private.enforce_member_limit() from public, anon, authenticated, service_role; grant execute on function private.enforce_member_limit() to authenticated; grant execute on function private.enforce_member_limit() to public;
revoke all on function private.enforce_project_limit() from public, anon, authenticated, service_role; grant execute on function private.enforce_project_limit() to authenticated; grant execute on function private.enforce_project_limit() to public;
revoke all on function private.inherit_company_from_project() from public, anon, authenticated, service_role; grant execute on function private.inherit_company_from_project() to authenticated; grant execute on function private.inherit_company_from_project() to public;
revoke all on function private.inherit_company_from_unit() from public, anon, authenticated, service_role; grant execute on function private.inherit_company_from_unit() to authenticated; grant execute on function private.inherit_company_from_unit() to public;
revoke all on function private.is_owner_of(p_company uuid) from public, anon, authenticated, service_role; grant execute on function private.is_owner_of(p_company uuid) to authenticated; grant execute on function private.is_owner_of(p_company uuid) to public;
revoke all on function private.is_staff() from public, anon, authenticated, service_role; grant execute on function private.is_staff() to authenticated; grant execute on function private.is_staff() to public;
revoke all on function private.member_company() from public, anon, authenticated, service_role; grant execute on function private.member_company() to authenticated; grant execute on function private.member_company() to public;
revoke all on function private.project_rank(p_project uuid) from public, anon, authenticated, service_role; grant execute on function private.project_rank(p_project uuid) to authenticated; grant execute on function private.project_rank(p_project uuid) to public;
revoke all on function private.projects_after_price_change() from public, anon, authenticated, service_role; grant execute on function private.projects_after_price_change() to authenticated; grant execute on function private.projects_after_price_change() to public;
revoke all on function private.refresh_unit_total(p_unit uuid) from public, anon, authenticated, service_role; grant execute on function private.refresh_unit_total(p_unit uuid) to authenticated; grant execute on function private.refresh_unit_total(p_unit uuid) to public;
revoke all on function private.touch_updated_at() from public, anon, authenticated, service_role; grant execute on function private.touch_updated_at() to authenticated; grant execute on function private.touch_updated_at() to public;
revoke all on function private.units_after_write() from public, anon, authenticated, service_role; grant execute on function private.units_after_write() to authenticated; grant execute on function private.units_after_write() to public;
revoke all on function private.units_before_write() from public, anon, authenticated, service_role; grant execute on function private.units_before_write() to authenticated; grant execute on function private.units_before_write() to public;
revoke all on function private.units_guard_viewer() from public, anon, authenticated, service_role; grant execute on function private.units_guard_viewer() to authenticated; grant execute on function private.units_guard_viewer() to public;
revoke all on function public.company_is_active(p_company uuid) from public, anon, authenticated, service_role; grant execute on function public.company_is_active(p_company uuid) to anon; grant execute on function public.company_is_active(p_company uuid) to authenticated; grant execute on function public.company_is_active(p_company uuid) to public; grant execute on function public.company_is_active(p_company uuid) to service_role;
revoke all on function public.project_is_public(p_project uuid) from public, anon, authenticated, service_role; grant execute on function public.project_is_public(p_project uuid) to anon; grant execute on function public.project_is_public(p_project uuid) to authenticated; grant execute on function public.project_is_public(p_project uuid) to public; grant execute on function public.project_is_public(p_project uuid) to service_role;
revoke all on function public.unit_charges(p_unit uuid) from public, anon, authenticated, service_role; grant execute on function public.unit_charges(p_unit uuid) to anon; grant execute on function public.unit_charges(p_unit uuid) to authenticated; grant execute on function public.unit_charges(p_unit uuid) to public; grant execute on function public.unit_charges(p_unit uuid) to service_role;
revoke all on function public.unit_effective_rate(p_unit uuid) from public, anon, authenticated, service_role; grant execute on function public.unit_effective_rate(p_unit uuid) to anon; grant execute on function public.unit_effective_rate(p_unit uuid) to authenticated; grant execute on function public.unit_effective_rate(p_unit uuid) to public; grant execute on function public.unit_effective_rate(p_unit uuid) to service_role;
revoke all on function public.unit_total_price(p_unit uuid) from public, anon, authenticated, service_role; grant execute on function public.unit_total_price(p_unit uuid) to anon; grant execute on function public.unit_total_price(p_unit uuid) to authenticated; grant execute on function public.unit_total_price(p_unit uuid) to public; grant execute on function public.unit_total_price(p_unit uuid) to service_role;
alter default privileges for role postgres in schema private revoke all on functions from public, anon, authenticated, service_role; alter default privileges for role postgres in schema private grant execute on functions to authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from public, anon, authenticated, service_role; alter default privileges for role postgres in schema public grant select, update, usage on sequences to anon; alter default privileges for role postgres in schema public grant select, update, usage on sequences to authenticated; alter default privileges for role postgres in schema public grant select, update, usage on sequences to service_role;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated, service_role; alter default privileges for role postgres in schema public grant execute on functions to anon; alter default privileges for role postgres in schema public grant execute on functions to authenticated; alter default privileges for role postgres in schema public grant execute on functions to service_role;
alter default privileges for role postgres in schema public revoke all on tables from public, anon, authenticated, service_role; alter default privileges for role postgres in schema public grant delete, insert, maintain, references, select, trigger, truncate, update on tables to anon; alter default privileges for role postgres in schema public grant delete, insert, maintain, references, select, trigger, truncate, update on tables to authenticated; alter default privileges for role postgres in schema public grant delete, insert, maintain, references, select, trigger, truncate, update on tables to service_role;

-- ── 13. Comments (17) ────────────────────

comment on view public.admins is 'TEMP v1 compat shim (2026-09-22): the deployed v1 login page reads admins without the archive schema. Drop once main is redeployed with a password-only login.';
comment on table public.phases is 'A launch or sales window. Distinct from `blocks`, which is a physical group of buildings.';
comment on column archive.company_subscriptions.deletion_due_at is 'Set by the lifecycle job when the buffer expires; wipe is manual (super confirms)';
comment on column archive.company_subscriptions.extra_projects is 'Paid add-on published projects (super-admin bumps after invoicing)';
comment on column archive.company_subscriptions.included_projects is 'Published projects included in the base plan';
comment on column archive.company_subscriptions.suspended_at is 'When the subscription entered suspended (starts the deletion buffer)';
comment on column public.buildings.possession_date is 'Handover month, stored as the 1st. Towers in one project hand over at different times.';
comment on column public.company_subscriptions.deleted_at is 'Soft delete. Recoverable until the cron hard-purges, 30 days later.';
comment on column public.company_subscriptions.expires_at is 'Contract end. The lifecycle cron suspends the company once this passes.';
comment on column public.company_subscriptions.max_projects is 'null = unlimited. Counts PUBLISHED projects only — drafts are always free. Used when project_limit_mode = ''total''.';
comment on column public.company_subscriptions.max_projects_by_kind is '{"apartment":5,"plotted":2}. PUBLISHED projects per kind. Missing kind = 0, not unlimited. Used when mode = ''per_type''.';
comment on column public.company_subscriptions.project_limit_mode is 'total → max_projects across all kinds. per_type → max_projects_by_kind, where a MISSING key means zero allowed.';
comment on column public.members.must_change_password is 'Set when a super admin issues a temporary password. The admin shell blocks every page until it is replaced.';
comment on column public.saas_leads.converted_company_id is 'Set when the lead became a tenant. Converted leads stay in the table — history beats a tidy list.';
comment on column public.saas_leads.email is 'Needed to provision the owner account when a lead converts to a company.';
comment on column public.units.phase_id is 'Set directly for plots. Apartment units inherit their phase from their building.';
comment on schema public is 'standard public schema';

-- ── 14. Storage buckets (configuration only) (10) ────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('brochures', 'brochures', true, 26214400, '{application/pdf,image/png,image/jpeg}'::text[]) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('documents', 'documents', false, 52428800, '{application/pdf,image/png,image/jpeg,image/webp}'::text[]) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('floor-plans', 'floor-plans', true, 26214400, '{image/png,image/jpeg,image/webp}'::text[]) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('media', 'media', true, 26214400, '{image/png,image/jpeg,image/webp,image/gif,image/svg+xml,application/pdf}'::text[]) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('plot-360', 'plot-360', true, 26214400, '{image/jpeg,image/png,image/webp}'::text[]) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('plot-docs', 'plot-docs', false, 26214400, '{application/pdf,image/png,image/jpeg}'::text[]) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('plot-gallery', 'plot-gallery', true, 10485760, '{image/png,image/jpeg,image/webp}'::text[]) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('project-media', 'project-media', true, 52428800, null) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('site-plans', 'site-plans', true, 26214400, '{image/png,image/jpeg,image/webp,application/pdf}'::text[]) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('thumbnails', 'thumbnails', true, 10485760, '{image/png,image/jpeg,image/webp}'::text[]) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ── 15. Event triggers (1) ────────────────────

create event trigger ensure_rls on ddl_command_end when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO') execute function archive.rls_auto_enable();

reset check_function_bodies;
select pg_catalog.set_config('search_path', '"$user", public, extensions', false);
