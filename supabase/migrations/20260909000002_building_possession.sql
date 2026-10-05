-- ═══════════════════════════════════════════════════════════════════════════
-- Possession date per building, and the phase guard that goes with it.
--
-- Written for the Structure layer of the project manage screen. Two changes,
-- both small, both required by that layer.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Possession per tower ───────────────────────────────────────────────
-- Towers in one project hand over at different times and it is one of the
-- first questions a buyer asks, so it belongs on the building, not the
-- project. Stored as a DATE pinned to the first of the month: possession is
-- quoted, sold and RERA-registered by the month ("Dec 2027"), never by the
-- day, and a date column still sorts and compares properly.
alter table public.buildings
  add column if not exists possession_date date;

comment on column public.buildings.possession_date is
  'Handover month for this building, stored as the first of that month. '
  'Null until the developer commits to one.';

-- ── 2. phase_id is structure, so a viewer may not change it ───────────────
-- private.units_guard_viewer() enumerates the columns a project VIEWER (rank
-- 1) may not touch — the rule being "status and nothing else". units.phase_id
-- was added after that function was written, so it is currently unguarded and
-- a viewer can move a plot between launch phases. It is re-created here with
-- phase_id added and nothing else changed.
--
-- NOTE for whoever applies this: the same function still leaves total_price,
-- width_ft, depth_ft, site_dimension, survey_number and boundaries_description
-- unguarded. That is a pre-existing gap outside this layer's scope and is
-- deliberately NOT changed here — raise it separately.
create or replace function private.units_guard_viewer()
returns trigger
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
begin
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
  or new.phase_id           is distinct from old.phase_id
  or new.project_id         is distinct from old.project_id
  or new.interior_plan_url  is distinct from old.interior_plan_url
  or new.tour_360_url       is distinct from old.tour_360_url then
    raise exception 'viewer role may only change unit status'
      using errcode = '42501';
  end if;

  return new;
end $function$;
