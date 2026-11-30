-- Office landscaping (review finding I2, 30 Nov 2026): stored roads follow the site.
--
-- office_projects.site_roads is in SITE PIXELS, the same frame as tower footprints and floor outlines.
-- The three editor actions that remap that frame (move all, bring in a site plan, replace the site plan)
-- remapped the outlines but not the roads, so one use on Manyata left its OpenStreetMap roads running
-- through the buildings. They now map the roads through the same transform (private.office_poly_map).
-- Road data that cannot be read is dropped instead (the viewer then draws its generated perimeter road):
-- roads out of line with the buildings are worse than none, and bad data must never block an editor action.
-- Checks: supabase/tests/office_landscaping_checks.sql.

create or replace function private.office_roads_map(p jsonb, ax numeric, bx numeric, ay numeric, by_ numeric)
returns jsonb
language plpgsql
immutable
set search_path to 'public', 'private', 'pg_temp'
as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' or coalesce(jsonb_typeof(p->'roads'), '') <> 'array' then
    return p;
  end if;
  return jsonb_set(p, '{roads}', coalesce((
    select jsonb_agg(case when jsonb_typeof(r->'p') = 'array'
                          then jsonb_set(r, '{p}', private.office_poly_map(r->'p', ax, bx, ay, by_))
                          else r end order by n)
      from jsonb_array_elements(p->'roads') with ordinality as z(r, n)
  ), '[]'::jsonb));
exception when others then
  return null;
end $$;

revoke all on function private.office_roads_map(jsonb, numeric, numeric, numeric, numeric) from public;
grant execute on function private.office_roads_map(jsonb, numeric, numeric, numeric, numeric) to authenticated, service_role;

comment on function private.office_roads_map(jsonb, numeric, numeric, numeric, numeric) is
  'site_roads mapped like office_poly_map (x*ax+bx, y*ay+by); unreadable road data -> null.';

-- Move every outline (and now the roads) by (dx, dy) site pixels.
create or replace function public.office_move_all(p_project uuid, p_dx numeric, p_dy numeric)
 returns void
 language plpgsql
 set search_path to 'public', 'private', 'pg_temp'
as $function$
begin
  perform private.office_require_write(p_project);
  update buildings set footprint = private.office_poly_map(footprint, 1, coalesce(p_dx, 0), 1, coalesce(p_dy, 0))
   where project_id = p_project and footprint is not null;
  update floors set outline = private.office_poly_map(outline, 1, coalesce(p_dx, 0), 1, coalesce(p_dy, 0))
   where project_id = p_project and outline is not null;
  update office_projects set site_roads = private.office_roads_map(site_roads, 1, coalesce(p_dx, 0), 1, coalesce(p_dy, 0))
   where project_id = p_project and site_roads is not null;
end $function$;

-- Bring in a site plan for a compound drawn on a grid: outlines (and now roads) scale to the image's pixels
-- and shift by (dx, dy).
create or replace function public.office_import_site_image(p_project uuid, p_url text, p_width integer, p_height integer, p_m_per_px numeric, p_dx numeric, p_dy numeric)
 returns void
 language plpgsql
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
     set site_m_per_px = p_m_per_px, site_scale_calibrated = true,
         site_roads = private.office_roads_map(site_roads, f, coalesce(p_dx, 0), f, coalesce(p_dy, 0)),
         updated_at = now()
   where project_id = p_project;
end $function$;

-- Replace the site plan with another image of the same area: outlines (and now roads) scale to its pixels.
create or replace function public.office_replace_site_image(p_project uuid, p_url text, p_width integer, p_height integer)
 returns void
 language plpgsql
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
  update office_projects
     set site_m_per_px = v_k * v_ow / p_width,
         site_roads = private.office_roads_map(site_roads, sx, 0, sy, 0),
         updated_at = now()
   where project_id = p_project;
end $function$;
