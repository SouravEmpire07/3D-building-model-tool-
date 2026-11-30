-- Managed office: the map position (projects.geo_bounds) follows the editor's site edits, the way the roads do.
-- Design: docs/superpowers/specs/2026-12-01-office-map-view-design.md §1b. Checks:
-- supabase/tests/office_map_position_follows_checks.sql.
--
-- geo_bounds is the north-up box of the whole site frame (0..site_plan_width by 0..site_plan_height px), and the staff
-- View in Map page puts every outline on the earth through it. Three editor functions move the content within the
-- frame or change the frame, so without this one routine edit would knock the model off its real spot (as once
-- happened to Manyata's roads). Rule: every point keeps its longitude and latitude. For an edit p' = s·p + d over a
-- new frame w' x h', with per-pixel steps ax = (east - west)/w and ay = (north - south)/h:
--     west' = west - d.x·ax/s      east'  = west'  + w'·ax/s
--     north' = north + d.y·ay/s    south' = north' - h'·ay/s
-- office_move_all: s = 1, d = the move. office_set_grid: s = 1, d = 0, new frame. office_import_site_image: the scale and
-- shift it already applies to the outlines, plus the new frame. office_replace_site_image scales the outlines with the
-- frame (x/w and y/h are kept), so the box is unchanged; office_set_scale changes metres per pixel, not pixels.

-- ── The box transform: pure, like private.office_roads_map ────────────────────
create or replace function private.office_geo_map(
  g jsonb, s numeric, dx numeric, dy numeric, old_w numeric, old_h numeric, new_w numeric, new_h numeric
)
returns jsonb
language plpgsql
immutable
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  w numeric; e numeric; so numeric; no numeric; ax numeric; ay numeric; w2 numeric; n2 numeric;
begin
  -- Anything not a usable box, or a degenerate edit, leaves the box exactly as it was (never wipes it).
  if g is null or jsonb_typeof(g) <> 'object'
     or jsonb_typeof(g->'west') <> 'number' or jsonb_typeof(g->'east') <> 'number'
     or jsonb_typeof(g->'south') <> 'number' or jsonb_typeof(g->'north') <> 'number'
     or s is null or s <= 0 or old_w is null or old_w <= 0 or old_h is null or old_h <= 0
     or new_w is null or new_w <= 0 or new_h is null or new_h <= 0 then
    return g;
  end if;
  w := (g->>'west')::numeric;  e := (g->>'east')::numeric;
  so := (g->>'south')::numeric; no := (g->>'north')::numeric;
  ax := (e - w) / old_w;
  ay := (no - so) / old_h;
  w2 := w - coalesce(dx, 0) * ax / s;
  n2 := no + coalesce(dy, 0) * ay / s;
  return g || jsonb_build_object('west', w2, 'east', w2 + new_w * ax / s,
                                 'south', n2 - new_h * ay / s, 'north', n2);
end $function$;

revoke all on function private.office_geo_map(jsonb, numeric, numeric, numeric, numeric, numeric, numeric, numeric) from public;
grant execute on function private.office_geo_map(jsonb, numeric, numeric, numeric, numeric, numeric, numeric, numeric)
  to authenticated, service_role;

-- ── Move every outline: the box moves back by the same amount ─────────────────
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
  update projects
     set geo_bounds = private.office_geo_map(geo_bounds, 1, coalesce(p_dx, 0), coalesce(p_dy, 0),
                                             site_plan_width, site_plan_height, site_plan_width, site_plan_height)
   where id = p_project and geo_bounds is not null;
end $function$;

-- ── Resize the blank grid: pixels stay, the box grows or shrinks with the frame ─
create or replace function public.office_set_grid(p_project uuid, p_width_m numeric, p_height_m numeric)
returns void
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_k numeric; v_img text; v_w int; v_h int;
begin
  perform private.office_require_write(p_project);
  select p.site_plan_image_url, op.site_m_per_px, p.site_plan_width, p.site_plan_height into v_img, v_k, v_w, v_h
    from projects p join office_projects op on op.project_id = p.id where p.id = p_project;
  if not found then raise exception 'OFFICE:not_office' using errcode = 'P0001'; end if;
  if v_img is not null then raise exception 'OFFICE:has_image' using errcode = 'P0001'; end if;
  update projects
     set site_plan_width = ceil(p_width_m / v_k)::int, site_plan_height = ceil(p_height_m / v_k)::int,
         geo_bounds = private.office_geo_map(geo_bounds, 1, 0, 0, v_w, v_h, ceil(p_width_m / v_k), ceil(p_height_m / v_k))
   where id = p_project;
  update office_projects set site_scale_calibrated = true, updated_at = now() where project_id = p_project;
end $function$;

-- ── Import a site image: the outlines' scale and shift, applied to the box too ─
create or replace function public.office_import_site_image(p_project uuid, p_url text, p_width integer, p_height integer, p_m_per_px numeric, p_dx numeric, p_dy numeric)
returns void
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_k numeric; f numeric; v_w int; v_h int;
begin
  perform private.office_require_write(p_project);
  if p_width is null or p_height is null or p_width <= 0 or p_height <= 0 then
    raise exception 'OFFICE:bad_image' using errcode = 'P0001';
  end if;
  if p_m_per_px is null or p_m_per_px <= 0 then raise exception 'OFFICE:bad_scale' using errcode = 'P0001'; end if;
  select site_m_per_px into v_k from office_projects where project_id = p_project;
  if not found then raise exception 'OFFICE:not_office' using errcode = 'P0001'; end if;
  select site_plan_width, site_plan_height into v_w, v_h from projects where id = p_project;
  f := v_k / p_m_per_px;
  update buildings set footprint = private.office_poly_map(footprint, f, coalesce(p_dx, 0), f, coalesce(p_dy, 0))
   where project_id = p_project and footprint is not null;
  update floors set outline = private.office_poly_map(outline, f, coalesce(p_dx, 0), f, coalesce(p_dy, 0))
   where project_id = p_project and outline is not null;
  update projects set site_plan_image_url = p_url, site_plan_width = p_width, site_plan_height = p_height,
         geo_bounds = private.office_geo_map(geo_bounds, f, coalesce(p_dx, 0), coalesce(p_dy, 0), v_w, v_h, p_width, p_height)
   where id = p_project;
  update office_projects
     set site_m_per_px = p_m_per_px, site_scale_calibrated = true,
         site_roads = private.office_roads_map(site_roads, f, coalesce(p_dx, 0), f, coalesce(p_dy, 0)),
         updated_at = now()
   where project_id = p_project;
end $function$;
