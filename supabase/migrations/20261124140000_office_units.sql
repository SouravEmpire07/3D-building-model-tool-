-- Managed office, Phase 4 migration C: tower codes, unit names, drawn/typed areas, unit functions.
-- Plan: docs/superpowers/plans/2026-11-24-phase-4-units-leases.md (Task 1).
-- Design: docs/superpowers/specs/2026-11-24-phase-4-units-leases-design.md (E5, E9).
-- Conventions as Phase 3: security invoker, explicit write check (42501), 'OFFICE:<code>' refusals.

-- ── columns ──────────────────────────────────────────────────────────────────

alter table public.office_buildings
  add column if not exists code text check (code ~ '^[A-Za-z0-9]{1,8}$');
create unique index if not exists office_buildings_project_code_key
  on public.office_buildings (project_id, upper(code)) where code is not null;
comment on column public.office_buildings.code is
  'Short tower code (1-8 letters/digits) used in unit names CODE-FFNN.';

alter table public.office_units
  add column if not exists area_is_typed boolean not null default false;
comment on column public.office_units.area_is_typed is
  'True when units.area_sqft was typed (chargeable area) and must not follow the drawn shape.';

-- ── Manyata demo backfill: codes from its existing unit names; its areas are typed ──

update public.office_buildings ob
   set code = c.code
  from (
    select u.building_id, min(split_part(u.number, '-', 1)) as code
      from public.units u
      join public.projects p on p.id = u.project_id
      join public.companies co on co.id = p.company_id
     where p.slug = 'manyata-tech-park' and co.slug = 'office-demo' and u.number like '%-%'
     group by u.building_id
  ) c
 where ob.building_id = c.building_id and ob.code is null;

-- The viewer guard has no allowance for a migration (no signed-in caller), so it is
-- switched off for this one backfill and back on in the same transaction.
alter table public.office_units disable trigger office_units_c_guard_viewer;
update public.office_units ou
   set area_is_typed = true
  from public.projects p join public.companies co on co.id = p.company_id
 where ou.project_id = p.id and p.slug = 'manyata-tech-park' and co.slug = 'office-demo';
alter table public.office_units enable trigger office_units_c_guard_viewer;

-- ── unit naming: office projects store the full name in units.number ─────────

update public.projects p
   set identifier_pattern = '{number}'
 where p.kind = 'managed_office'
   and not exists (select 1 from public.units u where u.project_id = p.id);

create or replace function public.office_create_project(
  p_company_id  uuid,
  p_name        text,
  p_slug        text,
  p_description text    default null,
  p_rera_number text    default null,
  p_latitude    numeric default null,
  p_longitude   numeric default null
)
returns uuid
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_id uuid;
begin
  insert into projects (
    company_id, name, slug, kind, description, rera_number, latitude, longitude,
    identifier_pattern, is_published, map_view_enabled
  ) values (
    p_company_id, p_name, p_slug, 'managed_office', p_description, p_rera_number, p_latitude, p_longitude,
    '{number}', false, false
  )
  returning id into v_id;

  insert into office_projects (project_id) values (v_id);
  return v_id;
end $function$;

-- CODE-FFNN: FF = two-digit level (00 ground), basements B1, B2…; NN as given.
create or replace function private.office_unit_name(p_code text, p_level int, p_nn text)
returns text
language sql
immutable
set search_path to 'public', 'private', 'pg_temp'
as $function$
  select upper(p_code) || '-'
         || case when p_level < 0 then 'B' || (-p_level)::text else lpad(p_level::text, 2, '0') end
         || upper(p_nn)
$function$;

-- Shoelace area of a jsonb [[x,y],…] polygon (absolute).
create or replace function private.office_poly_area(p jsonb)
returns numeric
language sql
immutable
set search_path to 'public', 'private', 'pg_temp'
as $function$
  select coalesce(abs(sum(
           (a.q->>0)::numeric * (b.q->>1)::numeric - (b.q->>0)::numeric * (a.q->>1)::numeric
         )) / 2, 0)
    from jsonb_array_elements(p) with ordinality as a(q, n)
    join jsonb_array_elements(p) with ordinality as b(q, m)
      on m = case when n = jsonb_array_length(p) then 1 else n + 1 end
   where jsonb_typeof(p) = 'array'
$function$;

-- Drawn area (sq ft) for every non-typed unit on a floor: plan px → metres over the
-- bounding box of the floor's own outline (else the tower footprint) and the site scale.
create or replace function private.office_recompute_area(p_floor uuid)
returns void
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_pw int; v_ph int; v_k numeric; v_ring jsonb; v_w numeric; v_h numeric; sx numeric; sy numeric;
begin
  select f.plan_width, f.plan_height, op.site_m_per_px, coalesce(f.outline, b.footprint)
    into v_pw, v_ph, v_k, v_ring
    from floors f
    join buildings b on b.id = f.building_id
    join office_projects op on op.project_id = f.project_id
   where f.id = p_floor;
  if not found or v_pw is null or v_ph is null or v_pw <= 0 or v_ph <= 0
     or v_ring is null or jsonb_typeof(v_ring) <> 'array' then
    return;
  end if;
  select max((q->>0)::numeric) - min((q->>0)::numeric), max((q->>1)::numeric) - min((q->>1)::numeric)
    into v_w, v_h from jsonb_array_elements(v_ring) q;
  sx := v_w * v_k / v_pw;
  sy := v_h * v_k / v_ph;
  update units u
     set area_sqft = greatest(1, round(private.office_poly_area(s.polygon) * sx * sy * 10.7639))
    from unit_shapes s, office_units ou
   where s.unit_id = u.id and s.floor_id = p_floor and s.is_primary
     and ou.unit_id = u.id and not ou.area_is_typed
     and u.floor_id = p_floor;
end $function$;

-- Phase 3's refit, now always ending with the area recompute (an outline or scale change
-- moves the units' size in metres, including on floors with a plan image, which stretch).
create or replace function private.office_refit_plan(p_floor uuid)
returns void
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_img text; v_ow int; v_oh int; v_k numeric; v_ring jsonb;
  v_w numeric; v_h numeric; v_nw int; v_nh int;
begin
  select f.plan_image_url, f.plan_width, f.plan_height, op.site_m_per_px, coalesce(f.outline, b.footprint)
    into v_img, v_ow, v_oh, v_k, v_ring
    from floors f
    join buildings b on b.id = f.building_id
    join office_projects op on op.project_id = f.project_id
   where f.id = p_floor;
  if not found or v_ring is null or jsonb_typeof(v_ring) <> 'array' then
    return;
  end if;

  if v_img is null then
    select max((q->>0)::numeric) - min((q->>0)::numeric), max((q->>1)::numeric) - min((q->>1)::numeric)
      into v_w, v_h
      from jsonb_array_elements(v_ring) q;
    v_nw := greatest(1, ceil(v_w * v_k * 10)::int);
    v_nh := greatest(1, ceil(v_h * v_k * 10)::int);
    if v_nw is distinct from v_ow or v_nh is distinct from v_oh then
      if v_ow is not null and v_oh is not null and v_ow > 0 and v_oh > 0 then
        update unit_shapes
           set polygon = private.office_poly_map(polygon, v_nw::numeric / v_ow, 0, v_nh::numeric / v_oh, 0, 1)
         where floor_id = p_floor;
      end if;
      update floors set plan_width = v_nw, plan_height = v_nh where id = p_floor;
    end if;
  end if;

  perform private.office_recompute_area(p_floor);
end $function$;

-- ── unit functions ───────────────────────────────────────────────────────────

create or replace function public.office_create_units(p_floor uuid, p_units jsonb)
returns uuid[]
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_proj uuid; v_co uuid; v_bld uuid; v_level int; v_code text;
  it jsonb; v_nn text; v_name text; v_id uuid; v_ids uuid[] := '{}';
begin
  select f.project_id, f.company_id, f.building_id, f.level into v_proj, v_co, v_bld, v_level
    from floors f where f.id = p_floor;
  perform private.office_require_write(v_proj);
  select code into v_code from office_buildings where building_id = v_bld;
  if v_code is null then raise exception 'OFFICE:needs_code' using errcode = 'P0001'; end if;
  if p_units is null or jsonb_typeof(p_units) <> 'array' or jsonb_array_length(p_units) = 0 then
    raise exception 'OFFICE:bad_outline' using errcode = 'P0001';
  end if;

  for it in select * from jsonb_array_elements(p_units) loop
    v_nn := it->>'nn';
    if v_nn is null or v_nn !~ '^[A-Za-z0-9]{1,4}$' then
      raise exception 'OFFICE:bad_unit_number' using errcode = 'P0001';
    end if;
    perform private.office_check_outline(it->'polygon');
    v_name := private.office_unit_name(v_code, v_level, v_nn);
    if exists (select 1 from units where project_id = v_proj and upper(number) = v_name) then
      raise exception 'OFFICE:duplicate_unit' using errcode = 'P0001';
    end if;
    insert into units (project_id, company_id, building_id, floor_id, number, identifier, area_sqft)
      values (v_proj, v_co, v_bld, p_floor, v_name, v_name, 1)
      returning id into v_id;
    insert into office_units (unit_id, unit_type, seat_capacity)
      values (v_id, coalesce((it->>'unit_type')::office_unit_type, 'suite'),
              nullif(it->>'seat_capacity', '')::int);
    insert into unit_shapes (unit_id, floor_id, polygon, is_primary)
      values (v_id, p_floor, it->'polygon', true);
    v_ids := v_ids || v_id;
  end loop;

  perform private.office_recompute_area(p_floor);
  return v_ids;
end $function$;

create or replace function public.office_update_unit_shape(p_unit uuid, p_polygon jsonb)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_proj uuid; v_floor uuid;
begin
  select project_id, floor_id into v_proj, v_floor from units where id = p_unit;
  perform private.office_require_write(v_proj);
  perform private.office_check_outline(p_polygon);
  update unit_shapes set polygon = p_polygon where unit_id = p_unit and floor_id = v_floor and is_primary;
  if not found then
    insert into unit_shapes (unit_id, floor_id, polygon, is_primary) values (p_unit, v_floor, p_polygon, true);
  end if;
  perform private.office_recompute_area(v_floor);
end $function$;

create or replace function public.office_rename_unit(p_unit uuid, p_nn text)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_proj uuid; v_level int; v_code text; v_name text;
begin
  select u.project_id, f.level, ob.code into v_proj, v_level, v_code
    from units u join floors f on f.id = u.floor_id
    left join office_buildings ob on ob.building_id = u.building_id
   where u.id = p_unit;
  perform private.office_require_write(v_proj);
  if v_code is null then raise exception 'OFFICE:needs_code' using errcode = 'P0001'; end if;
  if p_nn is null or p_nn !~ '^[A-Za-z0-9]{1,4}$' then
    raise exception 'OFFICE:bad_unit_number' using errcode = 'P0001';
  end if;
  v_name := private.office_unit_name(v_code, v_level, p_nn);
  if exists (select 1 from units where project_id = v_proj and upper(number) = v_name and id <> p_unit) then
    raise exception 'OFFICE:duplicate_unit' using errcode = 'P0001';
  end if;
  update units set number = v_name where id = p_unit;
end $function$;

create or replace function public.office_delete_unit(p_unit uuid)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_proj uuid;
begin
  select project_id into v_proj from units where id = p_unit;
  perform private.office_require_write(v_proj);
  if exists (select 1 from office_leases where unit_id = p_unit) then
    raise exception 'OFFICE:has_leases' using errcode = 'P0001';
  end if;
  delete from units where id = p_unit;
end $function$;

create or replace function public.office_set_tower_code(p_building uuid, p_code text)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_proj uuid; v_code text := upper(btrim(p_code));
begin
  select project_id into v_proj from buildings where id = p_building;
  perform private.office_require_write(v_proj);
  if v_code is null or v_code !~ '^[A-Z0-9]{1,8}$' then
    raise exception 'OFFICE:bad_code' using errcode = 'P0001';
  end if;
  if exists (select 1 from office_buildings where project_id = v_proj and upper(code) = v_code and building_id <> p_building) then
    raise exception 'OFFICE:duplicate_code' using errcode = 'P0001';
  end if;
  insert into office_buildings (building_id, code) values (p_building, v_code)
    on conflict (building_id) do update set code = excluded.code, updated_at = now();
  -- Rename the tower's units: CODE-FFNN → NEW-FFNN (the part after the first '-' is kept).
  update units u
     set number = v_code || '-' || substr(u.number, strpos(u.number, '-') + 1)
   where u.building_id = p_building and strpos(u.number, '-') > 0;
end $function$;

-- ── privileges ───────────────────────────────────────────────────────────────

revoke all on function private.office_unit_name(text, int, text) from public, anon;
revoke all on function private.office_poly_area(jsonb) from public, anon;
revoke all on function private.office_recompute_area(uuid) from public, anon;
grant execute on function private.office_unit_name(text, int, text) to authenticated, service_role;
grant execute on function private.office_poly_area(jsonb) to authenticated, service_role;
grant execute on function private.office_recompute_area(uuid) to authenticated, service_role;

revoke all on function public.office_create_units(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.office_update_unit_shape(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.office_rename_unit(uuid, text) from public, anon, authenticated;
revoke all on function public.office_delete_unit(uuid) from public, anon, authenticated;
revoke all on function public.office_set_tower_code(uuid, text) from public, anon, authenticated;
grant execute on function public.office_create_units(uuid, jsonb) to authenticated, service_role;
grant execute on function public.office_update_unit_shape(uuid, jsonb) to authenticated, service_role;
grant execute on function public.office_rename_unit(uuid, text) to authenticated, service_role;
grant execute on function public.office_delete_unit(uuid) to authenticated, service_role;
grant execute on function public.office_set_tower_code(uuid, text) to authenticated, service_role;
