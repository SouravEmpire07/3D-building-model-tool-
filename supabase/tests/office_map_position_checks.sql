-- Managed office: Manyata Tech Park's map position (projects.geo_bounds), set by
-- supabase/seed/office_demo_manyata_geo.sql, which supabase/seed/manyata/build_geo.py generates from the seed's
-- OpenStreetMap frame. The View in Map page reads it (docs/superpowers/specs/2026-12-01-office-map-view-design.md).
--
-- Safe to run on the LIVE database: one DO block that ALWAYS ends by raising, so nothing is ever committed.
--   Success: the error text is  OFFICE MAP POSITION: ALL 4 CHECKS PASSED
--   Failure: the error text is  CHECK FAILED: <corner> ...
--
-- The constants are build_geo.py's printed corners; test_build_geo.py fails if they drift from the seed.

do $$
declare
  v_west  constant numeric := 77.616008952202;
  v_east  constant numeric := 77.624437124379;
  v_south constant numeric := 13.041073437832;
  v_north constant numeric := 13.053548559960;
  g jsonb;
  n int := 0;
begin
  select geo_bounds into g from public.projects where slug = 'manyata-tech-park' and kind = 'managed_office';
  if g is null then
    raise exception 'CHECK FAILED: Manyata has no geo_bounds';
  end if;

  if abs((g->>'west')::numeric - v_west) > 1e-9 then raise exception 'CHECK FAILED: west %', g->>'west'; end if;
  n := n + 1;
  if abs((g->>'east')::numeric - v_east) > 1e-9 then raise exception 'CHECK FAILED: east %', g->>'east'; end if;
  n := n + 1;
  if abs((g->>'south')::numeric - v_south) > 1e-9 then raise exception 'CHECK FAILED: south %', g->>'south'; end if;
  n := n + 1;
  if abs((g->>'north')::numeric - v_north) > 1e-9 then raise exception 'CHECK FAILED: north %', g->>'north'; end if;
  n := n + 1;

  raise exception 'OFFICE MAP POSITION: ALL % CHECKS PASSED', n;
end $$;
