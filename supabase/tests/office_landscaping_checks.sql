-- Managed office, landscaping database checks
-- (docs/superpowers/specs/2026-11-27-office-3d-landscaping-design.md; review finding I2).
--
-- Stored roads (office_projects.site_roads) are in SITE PIXELS, the same frame as tower outlines, so every
-- editor action that remaps outlines must remap the roads too, or the roads end up running through buildings.
--
-- Safe to run on the LIVE database: everything happens inside one DO block that ALWAYS ends by raising an
-- exception, so the whole transaction is rolled back and nothing it creates is ever committed. It never
-- touches the Manyata demo.
--   Success: the error text is  OFFICE LANDSCAPING: ALL <n> CHECKS PASSED
--   Failure: the error text is  CHECK FAILED: <name> ...  (or the underlying error)
--
-- Run as `postgres` (e.g. the Supabase MCP execute_sql tool). Identities are switched with
-- set_config('role') + request.jwt.claims, the way PostgREST does.

do $$
declare
  n        int := 0;
  v_owner  uuid := gen_random_uuid();
  v_editor uuid := gen_random_uuid();
  v_co uuid; v_p uuid; v_roads jsonb; v_fp jsonb;
begin
  -- ── Setup (as postgres) ──────────────────────────────────────────────────────
  insert into auth.users (id, email) values
    (v_owner,  'zz-owner@office-land.invalid'),
    (v_editor, 'zz-editor@office-land.invalid');
  insert into public.companies (slug, name) values ('zz-office-land', 'ZZ Office Land') returning id into v_co;
  insert into public.members (id, company_id, email, is_owner) values
    (v_owner,  v_co, 'zz-owner@office-land.invalid',  true),
    (v_editor, v_co, 'zz-editor@office-land.invalid', false);
  insert into public.projects (company_id, slug, name, kind, map_view_enabled, identifier_pattern)
    values (v_co, 'zz-land', 'ZZ Land', 'managed_office', false, '{building}-{floor}{number}')
    returning id into v_p;
  insert into public.office_projects (project_id, site_m_per_px, site_roads)
    values (v_p, 0.1, '{"source":"osm","roads":[{"k":"main","p":[[10,10],[30,10]]},{"k":"path","p":[[0,0],[5,5],[9,1]]}]}');
  insert into public.buildings (project_id, company_id, name, kind, footprint)
    values (v_p, v_co, 'T', 'tower', '[[10,10],[20,10],[20,20],[10,20]]');
  insert into public.project_members (project_id, member_id, role) values (v_p, v_editor, 'editor');

  -- Everything below runs as the EDITOR.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);

  -- 1. Move all: roads move by the same offset as the outlines.
  perform public.office_move_all(v_p, 3, -2);
  select site_roads into v_roads from public.office_projects where project_id = v_p;
  select footprint into v_fp from public.buildings where project_id = v_p and name = 'T';
  if (v_fp->0->>0)::numeric <> 13 or (v_fp->0->>1)::numeric <> 8 then
    raise exception 'CHECK FAILED: move_all moves the outline (got %)', v_fp->0;
  end if;
  if (v_roads->'roads'->0->'p'->0->>0)::numeric <> 13 or (v_roads->'roads'->0->'p'->0->>1)::numeric <> 8
     or (v_roads->'roads'->1->'p'->2->>0)::numeric <> 12 or (v_roads->'roads'->1->'p'->2->>1)::numeric <> -1 then
    raise exception 'CHECK FAILED: move_all moves the roads with the outlines (got %)', v_roads;
  end if;
  if v_roads->>'source' <> 'osm' or v_roads->'roads'->0->>'k' <> 'main' or v_roads->'roads'->1->>'k' <> 'path' then
    raise exception 'CHECK FAILED: move_all keeps the road classes and the source (got %)', v_roads;
  end if;
  n := n + 1;

  -- 2. Bring in a site plan at a new scale: roads scale and shift exactly like the outlines.
  --    Old 0.1 m/px, new 0.05 m/px → factor 2, then offset (5, 7).
  perform public.office_import_site_image(v_p, 'https://x.invalid/site.png', 3000, 2000, 0.05, 5, 7);
  select site_roads into v_roads from public.office_projects where project_id = v_p;
  select footprint into v_fp from public.buildings where project_id = v_p and name = 'T';
  if (v_fp->0->>0)::numeric <> 31 or (v_fp->0->>1)::numeric <> 23 then
    raise exception 'CHECK FAILED: import maps the outline (got %)', v_fp->0;
  end if;
  if (v_roads->'roads'->0->'p'->0->>0)::numeric <> 31 or (v_roads->'roads'->0->'p'->0->>1)::numeric <> 23 then
    raise exception 'CHECK FAILED: import maps the roads like the outlines (got %)', v_roads->'roads'->0;
  end if;
  n := n + 1;

  -- 3. Replace the site plan with a sharper copy (same area, twice the pixels): roads scale with outlines.
  perform public.office_replace_site_image(v_p, 'https://x.invalid/site@2x.png', 6000, 4000);
  select site_roads into v_roads from public.office_projects where project_id = v_p;
  select footprint into v_fp from public.buildings where project_id = v_p and name = 'T';
  if (v_fp->0->>0)::numeric <> 62 or (v_fp->0->>1)::numeric <> 46 then
    raise exception 'CHECK FAILED: replace scales the outline (got %)', v_fp->0;
  end if;
  if (v_roads->'roads'->0->'p'->0->>0)::numeric <> 62 or (v_roads->'roads'->0->'p'->0->>1)::numeric <> 46 then
    raise exception 'CHECK FAILED: replace scales the roads like the outlines (got %)', v_roads->'roads'->0;
  end if;
  n := n + 1;

  -- 4. Broken road data never blocks an editor action: the roads are dropped (the view then draws its
  --    generated perimeter road) and the outlines still move.
  perform set_config('role', 'postgres', true);
  update public.office_projects set site_roads = '{"source":"osm","roads":[{"k":"main","p":[["a",1],[2,3]]}]}' where project_id = v_p;
  perform set_config('role', 'authenticated', true);
  perform public.office_move_all(v_p, 1, 1);
  select site_roads into v_roads from public.office_projects where project_id = v_p;
  select footprint into v_fp from public.buildings where project_id = v_p and name = 'T';
  if v_roads is not null then
    raise exception 'CHECK FAILED: broken roads are dropped, not kept out of line (got %)', v_roads;
  end if;
  if (v_fp->0->>0)::numeric <> 63 then
    raise exception 'CHECK FAILED: broken roads do not block move_all (got %)', v_fp->0;
  end if;
  n := n + 1;

  -- 5. No road data stays no road data.
  perform public.office_move_all(v_p, 1, 1);
  select site_roads into v_roads from public.office_projects where project_id = v_p;
  if v_roads is not null then
    raise exception 'CHECK FAILED: null roads stay null (got %)', v_roads;
  end if;
  n := n + 1;

  perform set_config('role', 'postgres', true);
  raise exception 'OFFICE LANDSCAPING: ALL % CHECKS PASSED', n;
end $$;
