-- Managed office, Phase 3 migration A: editor columns and site functions.
-- Plan: docs/superpowers/plans/2026-11-24-phase-3-editor.md (Task 1).
-- Design: docs/superpowers/specs/2026-11-24-phase-3-editor-design.md (D12–D14).
--
-- Every function runs with the CALLER's rights (security invoker), so RLS still
-- decides what may be written. They check can_write_project first and raise
-- 42501, because a policy alone turns a viewer's UPDATE into a silent no-op.
-- Refusals raise P0001 with a message starting 'OFFICE:' (mapped to sentences
-- by web/server/office/services/office-editor.service.ts).

alter table public.office_floors
  add column if not exists floor_height_m numeric check (floor_height_m > 0);
comment on column public.office_floors.floor_height_m is
  'This floor''s height in metres. Null = the tower''s buildings.floor_height_m.';

alter table public.office_projects
  add column if not exists site_scale_calibrated boolean not null default false;
comment on column public.office_projects.site_scale_calibrated is
  'True once the scale was set from two points on the plan, or typed as a blank grid in metres.';

-- ── helpers ──────────────────────────────────────────────────────────────────

-- Maps every [x, y] of a polygon to [x*ax + bx, y*ay + by], rounded to p_digits.
create or replace function private.office_poly_map(
  p jsonb, ax numeric, bx numeric, ay numeric, by_ numeric, p_digits int default 2
)
returns jsonb
language sql
immutable
set search_path to 'public', 'private', 'pg_temp'
as $function$
  select case when p is null or jsonb_typeof(p) <> 'array' then p else
    coalesce((
      select jsonb_agg(jsonb_build_array(
               round((q->>0)::numeric * ax + bx, p_digits),
               round((q->>1)::numeric * ay + by_, p_digits)) order by n)
        from jsonb_array_elements(p) with ordinality as z(q, n)
    ), '[]'::jsonb)
  end
$function$;

create or replace function private.office_require_write(p_project uuid)
returns void
language plpgsql
stable
set search_path to 'public', 'private', 'pg_temp'
as $function$
begin
  if p_project is null or not private.can_write_project(p_project) then
    raise exception 'permission denied: your role cannot edit this project' using errcode = '42501';
  end if;
end $function$;

-- Re-fits a floor without a plan image to 10 px per metre of its effective
-- outline (own outline, else the tower footprint) and rescales its unit shapes
-- so they stay registered (design D14). A floor with an image keeps the image's
-- natural size: the image and its units stretch with the outline instead.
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
  if not found or v_img is not null or v_ring is null or jsonb_typeof(v_ring) <> 'array' then
    return;
  end if;

  select max((q->>0)::numeric) - min((q->>0)::numeric), max((q->>1)::numeric) - min((q->>1)::numeric)
    into v_w, v_h
    from jsonb_array_elements(v_ring) q;
  v_nw := greatest(1, ceil(v_w * v_k * 10)::int);
  v_nh := greatest(1, ceil(v_h * v_k * 10)::int);
  if v_nw = v_ow and v_nh = v_oh then return; end if;

  if v_ow is not null and v_oh is not null and v_ow > 0 and v_oh > 0 then
    update unit_shapes
       set polygon = private.office_poly_map(polygon, v_nw::numeric / v_ow, 0, v_nh::numeric / v_oh, 0, 1)
     where floor_id = p_floor;
  end if;
  update floors set plan_width = v_nw, plan_height = v_nh where id = p_floor;
end $function$;

-- ── site functions ───────────────────────────────────────────────────────────

create or replace function public.office_set_grid(p_project uuid, p_width_m numeric, p_height_m numeric)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_k numeric; v_img text;
begin
  perform private.office_require_write(p_project);
  select p.site_plan_image_url, op.site_m_per_px into v_img, v_k
    from projects p join office_projects op on op.project_id = p.id where p.id = p_project;
  if not found then raise exception 'OFFICE:not_office' using errcode = 'P0001'; end if;
  if v_img is not null then raise exception 'OFFICE:has_image' using errcode = 'P0001'; end if;
  update projects
     set site_plan_width = ceil(p_width_m / v_k)::int, site_plan_height = ceil(p_height_m / v_k)::int
   where id = p_project;
  update office_projects set site_scale_calibrated = true, updated_at = now() where project_id = p_project;
end $function$;

create or replace function public.office_set_scale(p_project uuid, p_m_per_px numeric)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare r record;
begin
  perform private.office_require_write(p_project);
  if p_m_per_px is null or p_m_per_px <= 0 then raise exception 'OFFICE:bad_scale' using errcode = 'P0001'; end if;
  update office_projects
     set site_m_per_px = p_m_per_px, site_scale_calibrated = true, updated_at = now()
   where project_id = p_project;
  for r in select id from floors where project_id = p_project loop
    perform private.office_refit_plan(r.id);
  end loop;
end $function$;

create or replace function public.office_replace_site_image(p_project uuid, p_url text, p_width int, p_height int)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_img text; v_ow int; v_oh int; v_k numeric; v_towers int; sx numeric; sy numeric;
begin
  perform private.office_require_write(p_project);
  if p_width is null or p_height is null or p_width <= 0 or p_height <= 0 then
    raise exception 'OFFICE:bad_image' using errcode = 'P0001';
  end if;
  select p.site_plan_image_url, p.site_plan_width, p.site_plan_height, op.site_m_per_px
    into v_img, v_ow, v_oh, v_k
    from projects p join office_projects op on op.project_id = p.id where p.id = p_project;
  if not found then raise exception 'OFFICE:not_office' using errcode = 'P0001'; end if;
  select count(*) into v_towers from buildings where project_id = p_project and footprint is not null;

  if v_img is null then
    if v_towers > 0 then raise exception 'OFFICE:needs_import' using errcode = 'P0001'; end if;
    update projects set site_plan_image_url = p_url, site_plan_width = p_width, site_plan_height = p_height
     where id = p_project;
    update office_projects set site_scale_calibrated = false, updated_at = now() where project_id = p_project;
    return;
  end if;

  if abs((p_width::numeric / p_height) - (v_ow::numeric / v_oh)) / (v_ow::numeric / v_oh) > 0.01 then
    raise exception 'OFFICE:aspect' using errcode = 'P0001';
  end if;
  sx := p_width::numeric / v_ow;
  sy := p_height::numeric / v_oh;
  update buildings set footprint = private.office_poly_map(footprint, sx, 0, sy, 0)
   where project_id = p_project and footprint is not null;
  update floors set outline = private.office_poly_map(outline, sx, 0, sy, 0)
   where project_id = p_project and outline is not null;
  update projects set site_plan_image_url = p_url, site_plan_width = p_width, site_plan_height = p_height
   where id = p_project;
  update office_projects set site_m_per_px = v_k * v_ow / p_width, updated_at = now() where project_id = p_project;
end $function$;

create or replace function public.office_import_site_image(
  p_project uuid, p_url text, p_width int, p_height int, p_m_per_px numeric, p_dx numeric, p_dy numeric
)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_k numeric; f numeric;
begin
  perform private.office_require_write(p_project);
  if p_width is null or p_height is null or p_width <= 0 or p_height <= 0 then
    raise exception 'OFFICE:bad_image' using errcode = 'P0001';
  end if;
  if p_m_per_px is null or p_m_per_px <= 0 then raise exception 'OFFICE:bad_scale' using errcode = 'P0001'; end if;
  select site_m_per_px into v_k from office_projects where project_id = p_project;
  if not found then raise exception 'OFFICE:not_office' using errcode = 'P0001'; end if;
  f := v_k / p_m_per_px;
  update buildings set footprint = private.office_poly_map(footprint, f, coalesce(p_dx, 0), f, coalesce(p_dy, 0))
   where project_id = p_project and footprint is not null;
  update floors set outline = private.office_poly_map(outline, f, coalesce(p_dx, 0), f, coalesce(p_dy, 0))
   where project_id = p_project and outline is not null;
  update projects set site_plan_image_url = p_url, site_plan_width = p_width, site_plan_height = p_height
   where id = p_project;
  update office_projects
     set site_m_per_px = p_m_per_px, site_scale_calibrated = true, updated_at = now()
   where project_id = p_project;
end $function$;

create or replace function public.office_move_all(p_project uuid, p_dx numeric, p_dy numeric)
returns void
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
begin
  perform private.office_require_write(p_project);
  update buildings set footprint = private.office_poly_map(footprint, 1, coalesce(p_dx, 0), 1, coalesce(p_dy, 0))
   where project_id = p_project and footprint is not null;
  update floors set outline = private.office_poly_map(outline, 1, coalesce(p_dx, 0), 1, coalesce(p_dy, 0))
   where project_id = p_project and outline is not null;
end $function$;

-- ── privileges ───────────────────────────────────────────────────────────────

revoke all on function private.office_poly_map(jsonb, numeric, numeric, numeric, numeric, int) from public, anon;
revoke all on function private.office_require_write(uuid) from public, anon;
revoke all on function private.office_refit_plan(uuid) from public, anon;
grant execute on function private.office_poly_map(jsonb, numeric, numeric, numeric, numeric, int) to authenticated, service_role;
grant execute on function private.office_require_write(uuid) to authenticated, service_role;
grant execute on function private.office_refit_plan(uuid) to authenticated, service_role;

revoke all on function public.office_set_grid(uuid, numeric, numeric) from public, anon, authenticated;
revoke all on function public.office_set_scale(uuid, numeric) from public, anon, authenticated;
revoke all on function public.office_replace_site_image(uuid, text, int, int) from public, anon, authenticated;
revoke all on function public.office_import_site_image(uuid, text, int, int, numeric, numeric, numeric) from public, anon, authenticated;
revoke all on function public.office_move_all(uuid, numeric, numeric) from public, anon, authenticated;
grant execute on function public.office_set_grid(uuid, numeric, numeric) to authenticated, service_role;
grant execute on function public.office_set_scale(uuid, numeric) to authenticated, service_role;
grant execute on function public.office_replace_site_image(uuid, text, int, int) to authenticated, service_role;
grant execute on function public.office_import_site_image(uuid, text, int, int, numeric, numeric, numeric) to authenticated, service_role;
grant execute on function public.office_move_all(uuid, numeric, numeric) to authenticated, service_role;
