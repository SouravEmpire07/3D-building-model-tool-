-- Managed office, Phase 3 migration B: tower and floor functions.
-- Plan: docs/superpowers/plans/2026-11-24-phase-3-editor.md (Task 2).
-- Same conventions as 20261124120000_office_editor_site.sql: security invoker,
-- explicit write check (42501), refusals as P0001 'OFFICE:<code>'.
--
-- floors → units and floors → unit_shapes CASCADE in the database, so every
-- path here that removes floors first refuses when any of them has units
-- (design D11, in line with decision 25).

create or replace function private.office_floor_label(p_level int)
returns text
language sql
immutable
set search_path to 'public', 'private', 'pg_temp'
as $function$
  select case when p_level < 0 then 'B' || (-p_level)::text
              when p_level = 0 then 'G'
              else p_level::text end
$function$;

create or replace function private.office_check_outline(p jsonb)
returns void
language plpgsql
immutable
set search_path to 'public', 'private', 'pg_temp'
as $function$
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) < 3 then
    raise exception 'OFFICE:bad_outline' using errcode = 'P0001';
  end if;
end $function$;

-- Adds every missing level from p_from to p_to (with its office_floors row),
-- then refits each floor's blank plan.
create or replace function private.office_add_floors(p_building uuid, p_from int, p_to int)
returns void
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_proj uuid; v_co uuid; v_kind building_kind; v_id uuid; l int;
begin
  select project_id, company_id, kind into v_proj, v_co, v_kind from buildings where id = p_building;
  for l in p_from .. p_to loop
    if not exists (select 1 from floors where building_id = p_building and level = l) then
      insert into floors (building_id, project_id, company_id, level, label, kind)
        values (p_building, v_proj, v_co, l, private.office_floor_label(l),
                case when v_kind = 'amenity' then 'amenity'::floor_kind else 'office'::floor_kind end)
        returning id into v_id;
      insert into office_floors (floor_id) values (v_id);
      perform private.office_refit_plan(v_id);
    end if;
  end loop;
end $function$;

create or replace function public.office_create_tower(
  p_project uuid, p_block uuid, p_name text, p_kind building_kind, p_footprint jsonb,
  p_floor_height_m numeric, p_basements int, p_above int
)
returns uuid
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_co uuid; v_id uuid; v_order int;
begin
  perform private.office_require_write(p_project);
  perform private.office_check_outline(p_footprint);
  if p_basements is null or p_above is null or p_basements < 0 or p_above < 1 then
    raise exception 'OFFICE:bad_range' using errcode = 'P0001';
  end if;
  select company_id into v_co from projects where id = p_project and kind = 'managed_office';
  if not found then raise exception 'OFFICE:not_office' using errcode = 'P0001'; end if;
  if p_block is not null and not exists (select 1 from blocks where id = p_block and project_id = p_project) then
    raise exception 'OFFICE:bad_block' using errcode = 'P0001';
  end if;
  select coalesce(max(display_order), 0) + 1 into v_order from buildings where project_id = p_project;

  insert into buildings (project_id, company_id, block_id, name, kind, footprint, floor_height_m, display_order, is_sellable)
    values (p_project, v_co, p_block, btrim(p_name), coalesce(p_kind, 'tower'), p_footprint, p_floor_height_m, v_order,
            coalesce(p_kind, 'tower') <> 'amenity')
    returning id into v_id;
  insert into office_buildings (building_id) values (v_id);
  perform private.office_add_floors(v_id, -p_basements, p_above - 1);
  return v_id;
end $function$;

create or replace function public.office_update_tower(
  p_building uuid, p_name text, p_block uuid, p_kind building_kind, p_footprint jsonb, p_floor_height_m numeric
)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_proj uuid; r record;
begin
  select project_id into v_proj from buildings where id = p_building;
  perform private.office_require_write(v_proj);
  perform private.office_check_outline(p_footprint);
  if p_block is not null and not exists (select 1 from blocks where id = p_block and project_id = v_proj) then
    raise exception 'OFFICE:bad_block' using errcode = 'P0001';
  end if;
  update buildings
     set name = btrim(p_name), block_id = p_block, kind = coalesce(p_kind, kind), footprint = p_footprint,
         floor_height_m = p_floor_height_m, is_sellable = coalesce(p_kind, kind) <> 'amenity'
   where id = p_building;
  update floors
     set kind = case when p_kind = 'amenity' then 'amenity'::floor_kind else 'office'::floor_kind end
   where building_id = p_building and kind in ('office', 'amenity');
  for r in select id from floors where building_id = p_building and outline is null loop
    perform private.office_refit_plan(r.id);
  end loop;
end $function$;

create or replace function public.office_set_floor_count(p_building uuid, p_basements int, p_above int)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_proj uuid;
begin
  select project_id into v_proj from buildings where id = p_building;
  perform private.office_require_write(v_proj);
  if p_basements is null or p_above is null or p_basements < 0 or p_above < 1 then
    raise exception 'OFFICE:bad_range' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from units u join floors f on f.id = u.floor_id
     where f.building_id = p_building and (f.level < -p_basements or f.level > p_above - 1)
  ) then
    raise exception 'OFFICE:has_units' using errcode = 'P0001';
  end if;
  delete from floors where building_id = p_building and (level < -p_basements or level > p_above - 1);
  perform private.office_add_floors(p_building, -p_basements, p_above - 1);
end $function$;

create or replace function public.office_delete_tower(p_building uuid)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_proj uuid;
begin
  select project_id into v_proj from buildings where id = p_building;
  perform private.office_require_write(v_proj);
  if exists (select 1 from units where building_id = p_building)
     or exists (select 1 from units u join floors f on f.id = u.floor_id where f.building_id = p_building) then
    raise exception 'OFFICE:has_units' using errcode = 'P0001';
  end if;
  delete from buildings where id = p_building;
end $function$;

create or replace function public.office_apply_floor_range(
  p_building uuid, p_from int, p_to int, p_outline jsonb, p_clear_outline boolean,
  p_height numeric, p_clear_height boolean
)
returns int
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_proj uuid; v_n int; r record;
begin
  select project_id into v_proj from buildings where id = p_building;
  perform private.office_require_write(v_proj);
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'OFFICE:bad_range' using errcode = 'P0001';
  end if;
  select count(*) into v_n from floors where building_id = p_building and level between p_from and p_to;
  if v_n <> p_to - p_from + 1 then raise exception 'OFFICE:bad_range' using errcode = 'P0001'; end if;
  if p_outline is not null then perform private.office_check_outline(p_outline); end if;
  if p_height is not null and p_height <= 0 then raise exception 'OFFICE:bad_height' using errcode = 'P0001'; end if;

  for r in select id from floors where building_id = p_building and level between p_from and p_to loop
    if p_outline is not null then
      update floors set outline = p_outline where id = r.id;
    elsif coalesce(p_clear_outline, false) then
      update floors set outline = null where id = r.id;
    end if;
    if p_height is not null or coalesce(p_clear_height, false) then
      insert into office_floors (floor_id, floor_height_m) values (r.id, p_height)
        on conflict (floor_id) do update set floor_height_m = excluded.floor_height_m, updated_at = now();
    end if;
    perform private.office_refit_plan(r.id);
  end loop;
  return v_n;
end $function$;

create or replace function public.office_set_floor_plan(p_floor uuid, p_url text, p_width int, p_height int)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_proj uuid; v_ow int; v_oh int;
begin
  select project_id, plan_width, plan_height into v_proj, v_ow, v_oh from floors where id = p_floor;
  perform private.office_require_write(v_proj);
  if p_url is null then
    update floors set plan_image_url = null where id = p_floor;
    perform private.office_refit_plan(p_floor);
    return;
  end if;
  if p_width is null or p_height is null or p_width <= 0 or p_height <= 0 then
    raise exception 'OFFICE:bad_image' using errcode = 'P0001';
  end if;
  if v_ow is not null and v_oh is not null and v_ow > 0 and v_oh > 0 and (v_ow <> p_width or v_oh <> p_height) then
    update unit_shapes
       set polygon = private.office_poly_map(polygon, p_width::numeric / v_ow, 0, p_height::numeric / v_oh, 0, 1)
     where floor_id = p_floor;
  end if;
  update floors set plan_image_url = p_url, plan_width = p_width, plan_height = p_height where id = p_floor;
end $function$;

revoke all on function private.office_floor_label(int) from public, anon;
revoke all on function private.office_check_outline(jsonb) from public, anon;
revoke all on function private.office_add_floors(uuid, int, int) from public, anon;
grant execute on function private.office_floor_label(int) to authenticated, service_role;
grant execute on function private.office_check_outline(jsonb) to authenticated, service_role;
grant execute on function private.office_add_floors(uuid, int, int) to authenticated, service_role;

revoke all on function public.office_create_tower(uuid, uuid, text, building_kind, jsonb, numeric, int, int) from public, anon, authenticated;
revoke all on function public.office_update_tower(uuid, text, uuid, building_kind, jsonb, numeric) from public, anon, authenticated;
revoke all on function public.office_set_floor_count(uuid, int, int) from public, anon, authenticated;
revoke all on function public.office_delete_tower(uuid) from public, anon, authenticated;
revoke all on function public.office_apply_floor_range(uuid, int, int, jsonb, boolean, numeric, boolean) from public, anon, authenticated;
revoke all on function public.office_set_floor_plan(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.office_create_tower(uuid, uuid, text, building_kind, jsonb, numeric, int, int) to authenticated, service_role;
grant execute on function public.office_update_tower(uuid, text, uuid, building_kind, jsonb, numeric) to authenticated, service_role;
grant execute on function public.office_set_floor_count(uuid, int, int) to authenticated, service_role;
grant execute on function public.office_delete_tower(uuid) to authenticated, service_role;
grant execute on function public.office_apply_floor_range(uuid, int, int, jsonb, boolean, numeric, boolean) to authenticated, service_role;
grant execute on function public.office_set_floor_plan(uuid, text, int, int) to authenticated, service_role;
