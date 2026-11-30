-- Managed office: the map position (projects.geo_bounds) follows the editor's site edits, the way the roads do
-- (migration 20261201130000_office_geo_follows_site.sql; design docs/superpowers/specs/2026-12-01-office-map-view-design.md §1b).
-- Every point must keep its longitude and latitude when the content moves within the frame or the frame changes.
--
-- Safe to run on the LIVE database: one DO block that ALWAYS ends by raising, so nothing is ever committed.
--   Success: the error text is  OFFICE MAP POSITION FOLLOWS: ALL 5 CHECKS PASSED
--   Failure: the error text is  CHECK FAILED: <what> ...
-- Run as `postgres` (Supabase MCP execute_sql); identities switch with set_config('role') + request.jwt.claims.
-- The corner values are chosen so every edit lands on whole pixels (no rounding in office_poly_map).

do $$
declare
  n        int := 0;
  v_owner  uuid := gen_random_uuid();
  v_editor uuid := gen_random_uuid();
  v_co uuid; v_p uuid; v_q uuid; v_b uuid;
  v_lng0 numeric; v_lat0 numeric; v_lng numeric; v_lat numeric; v_x numeric; v_y numeric;
begin
  -- ── Setup (as postgres): two grid projects of 1000 x 500 px at 0.1 m/px; only the first has a map position ──
  insert into auth.users (id, email) values
    (v_owner,  'zz-owner@office-mpf.invalid'),
    (v_editor, 'zz-editor@office-mpf.invalid');
  insert into public.companies (slug, name) values ('zz-office-mpf', 'ZZ Office MPF') returning id into v_co;
  insert into public.members (id, company_id, email, is_owner) values
    (v_owner,  v_co, 'zz-owner@office-mpf.invalid',  true),
    (v_editor, v_co, 'zz-editor@office-mpf.invalid', false);
  insert into public.projects (company_id, slug, name, kind, map_view_enabled, identifier_pattern)
    values (v_co, 'zz-mpf-geo', 'ZZ Geo', 'managed_office', false, '{number}') returning id into v_p;
  insert into public.office_projects (project_id) values (v_p);
  insert into public.projects (company_id, slug, name, kind, map_view_enabled, identifier_pattern)
    values (v_co, 'zz-mpf-plain', 'ZZ Plain', 'managed_office', false, '{number}') returning id into v_q;
  insert into public.office_projects (project_id) values (v_q);
  insert into public.project_members (project_id, member_id, role) values (v_p, v_editor, 'editor'), (v_q, v_editor, 'editor');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  perform public.office_set_grid(v_p, 100, 50);
  perform public.office_set_grid(v_q, 100, 50);

  perform set_config('role', 'postgres', true);
  insert into public.buildings (project_id, company_id, name, footprint, floor_height_m)
    values (v_p, v_co, 'G1', '[[100,100],[300,100],[300,400],[100,400]]', 4) returning id into v_b;
  insert into public.buildings (project_id, company_id, name, footprint, floor_height_m)
    values (v_q, v_co, 'Q1', '[[100,100],[300,100],[300,400],[100,400]]', 4);
  update public.projects set geo_bounds = '{"west": 77.0, "east": 77.01, "south": 13.0, "north": 13.005}' where id = v_p;
  perform set_config('role', 'authenticated', true);

  -- Where the building's first corner is on the earth, through the current box and frame.
  select s.west + c.x / s.w * (s.east - s.west), s.north - c.y / s.h * (s.north - s.south)
    into v_lng0, v_lat0
    from (select (geo_bounds->>'west')::numeric west, (geo_bounds->>'east')::numeric east,
                 (geo_bounds->>'south')::numeric south, (geo_bounds->>'north')::numeric north,
                 site_plan_width::numeric w, site_plan_height::numeric h
            from public.projects where id = v_p) s,
         (select (footprint->0->>0)::numeric x, (footprint->0->>1)::numeric y from public.buildings where id = v_b) c;

  -- 1. Move-all shifts every outline; the box shifts back, so the corner stays put on the earth.
  perform public.office_move_all(v_p, 30, -20);
  select s.west + c.x / s.w * (s.east - s.west), s.north - c.y / s.h * (s.north - s.south), c.x, c.y
    into v_lng, v_lat, v_x, v_y
    from (select (geo_bounds->>'west')::numeric west, (geo_bounds->>'east')::numeric east,
                 (geo_bounds->>'south')::numeric south, (geo_bounds->>'north')::numeric north,
                 site_plan_width::numeric w, site_plan_height::numeric h
            from public.projects where id = v_p) s,
         (select (footprint->0->>0)::numeric x, (footprint->0->>1)::numeric y from public.buildings where id = v_b) c;
  if v_x <> 130 or v_y <> 80 then raise exception 'CHECK FAILED: move-all setup (corner at %, %)', v_x, v_y; end if;
  if abs(v_lng - v_lng0) > 1e-10 or abs(v_lat - v_lat0) > 1e-10 then
    raise exception 'CHECK FAILED: move-all keeps longitude/latitude (off by %, %)', v_lng - v_lng0, v_lat - v_lat0;
  end if;
  n := n + 1;

  -- 2. Resizing the grid keeps every pixel; the box grows with the frame.
  perform public.office_set_grid(v_p, 150, 80);
  select s.west + c.x / s.w * (s.east - s.west), s.north - c.y / s.h * (s.north - s.south), c.x, c.y
    into v_lng, v_lat, v_x, v_y
    from (select (geo_bounds->>'west')::numeric west, (geo_bounds->>'east')::numeric east,
                 (geo_bounds->>'south')::numeric south, (geo_bounds->>'north')::numeric north,
                 site_plan_width::numeric w, site_plan_height::numeric h
            from public.projects where id = v_p) s,
         (select (footprint->0->>0)::numeric x, (footprint->0->>1)::numeric y from public.buildings where id = v_b) c;
  if v_x <> 130 or v_y <> 80 then raise exception 'CHECK FAILED: grid resize moved pixels (%, %)', v_x, v_y; end if;
  if abs(v_lng - v_lng0) > 1e-10 or abs(v_lat - v_lat0) > 1e-10 then
    raise exception 'CHECK FAILED: grid resize keeps longitude/latitude (off by %, %)', v_lng - v_lng0, v_lat - v_lat0;
  end if;
  n := n + 1;

  -- 3. Importing an image at 0.05 m/px scales the outlines by 2 and shifts them by (5, 7).
  perform public.office_import_site_image(v_p, 'https://x.invalid/mpf-a.png', 3000, 1600, 0.05, 5, 7);
  select s.west + c.x / s.w * (s.east - s.west), s.north - c.y / s.h * (s.north - s.south), c.x, c.y
    into v_lng, v_lat, v_x, v_y
    from (select (geo_bounds->>'west')::numeric west, (geo_bounds->>'east')::numeric east,
                 (geo_bounds->>'south')::numeric south, (geo_bounds->>'north')::numeric north,
                 site_plan_width::numeric w, site_plan_height::numeric h
            from public.projects where id = v_p) s,
         (select (footprint->0->>0)::numeric x, (footprint->0->>1)::numeric y from public.buildings where id = v_b) c;
  if v_x <> 265 or v_y <> 167 then raise exception 'CHECK FAILED: image import setup (corner at %, %)', v_x, v_y; end if;
  if abs(v_lng - v_lng0) > 1e-10 or abs(v_lat - v_lat0) > 1e-10 then
    raise exception 'CHECK FAILED: image import keeps longitude/latitude (off by %, %)', v_lng - v_lng0, v_lat - v_lat0;
  end if;
  n := n + 1;

  -- 4. Replacing the image scales the outlines with the frame: the box needs no change.
  perform public.office_replace_site_image(v_p, 'https://x.invalid/mpf-b.png', 6000, 3200);
  select s.west + c.x / s.w * (s.east - s.west), s.north - c.y / s.h * (s.north - s.south), c.x, c.y
    into v_lng, v_lat, v_x, v_y
    from (select (geo_bounds->>'west')::numeric west, (geo_bounds->>'east')::numeric east,
                 (geo_bounds->>'south')::numeric south, (geo_bounds->>'north')::numeric north,
                 site_plan_width::numeric w, site_plan_height::numeric h
            from public.projects where id = v_p) s,
         (select (footprint->0->>0)::numeric x, (footprint->0->>1)::numeric y from public.buildings where id = v_b) c;
  if v_x <> 530 or v_y <> 334 then raise exception 'CHECK FAILED: image replace setup (corner at %, %)', v_x, v_y; end if;
  if abs(v_lng - v_lng0) > 1e-10 or abs(v_lat - v_lat0) > 1e-10 then
    raise exception 'CHECK FAILED: image replace keeps longitude/latitude (off by %, %)', v_lng - v_lng0, v_lat - v_lat0;
  end if;
  n := n + 1;

  -- 5. A project without a map position stays without one.
  perform public.office_move_all(v_q, 10, 10);
  if (select geo_bounds from public.projects where id = v_q) is not null then
    raise exception 'CHECK FAILED: a project without a map position gained one';
  end if;
  n := n + 1;

  perform set_config('role', 'postgres', true);
  raise exception 'OFFICE MAP POSITION FOLLOWS: ALL % CHECKS PASSED', n;
end $$;
