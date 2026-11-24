-- Managed office, Phase 3 database checks (docs/superpowers/plans/2026-11-24-phase-3-editor.md, Tasks 1–2).
--
-- Safe to run on the LIVE database: everything happens inside one DO block that
-- ALWAYS ends by raising an exception, so the whole transaction is rolled back
-- and nothing it creates is ever committed. It never touches the Manyata demo.
--   Success: the error text is  OFFICE PHASE 3: ALL <n> CHECKS PASSED
--   Failure: the error text is  CHECK FAILED: <name> ...  (or the underlying error)
--
-- Run as `postgres` (e.g. the Supabase MCP execute_sql tool). Identities are
-- switched with set_config('role') + request.jwt.claims, the way PostgREST does.

do $$
declare
  n        int := 0;
  v_owner  uuid := gen_random_uuid();
  v_editor uuid := gen_random_uuid();
  v_viewer uuid := gen_random_uuid();
  v_co uuid; v_grid uuid; v_img uuid; v_bld uuid; v_bld2 uuid;
  v_txt text; v_ok boolean; v_json jsonb; v_num numeric; v_w int; v_h int; v_b boolean;
begin
  -- ── Setup (as postgres) ──────────────────────────────────────────────────────
  insert into auth.users (id, email) values
    (v_owner,  'zz-owner@office-p3.invalid'),
    (v_editor, 'zz-editor@office-p3.invalid'),
    (v_viewer, 'zz-viewer@office-p3.invalid');
  insert into public.companies (slug, name) values ('zz-office-p3', 'ZZ Office P3') returning id into v_co;
  insert into public.members (id, company_id, email, is_owner) values
    (v_owner,  v_co, 'zz-owner@office-p3.invalid',  true),
    (v_editor, v_co, 'zz-editor@office-p3.invalid', false),
    (v_viewer, v_co, 'zz-viewer@office-p3.invalid', false);
  insert into public.projects (company_id, slug, name, kind, map_view_enabled, identifier_pattern)
    values (v_co, 'zz-p3-grid', 'ZZ Grid', 'managed_office', false, '{building}-{floor}{number}')
    returning id into v_grid;
  insert into public.office_projects (project_id) values (v_grid);
  insert into public.projects (company_id, slug, name, kind, map_view_enabled, identifier_pattern)
    values (v_co, 'zz-p3-img', 'ZZ Image', 'managed_office', false, '{building}-{floor}{number}')
    returning id into v_img;
  insert into public.office_projects (project_id) values (v_img);
  insert into public.project_members (project_id, member_id, role) values
    (v_grid, v_editor, 'editor'), (v_grid, v_viewer, 'viewer'),
    (v_img, v_editor, 'editor'), (v_img, v_viewer, 'viewer');

  -- Everything below runs as the EDITOR unless a check says otherwise.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);

  -- ── Site checks (Task 1) ─────────────────────────────────────────────────────

  -- grid sets size from metres
  perform public.office_set_grid(v_grid, 100, 50);
  select site_plan_width, site_plan_height into v_w, v_h from public.projects where id = v_grid;
  select site_scale_calibrated into v_b from public.office_projects where project_id = v_grid;
  if v_w <> 1000 or v_h <> 500 or not v_b then
    raise exception 'CHECK FAILED: grid sets size from metres (% x %, calibrated %)', v_w, v_h, v_b;
  end if;
  n := n + 1;

  -- a tower on each project (direct insert; tower functions are checked in Task 2)
  insert into public.buildings (project_id, company_id, name, footprint, floor_height_m)
    values (v_grid, v_co, 'G1', '[[10,20],[210,20],[210,320],[10,320]]', 4) returning id into v_bld;

  -- scale keeps pixels
  perform public.office_set_scale(v_grid, 0.2);
  select footprint into v_json from public.buildings where id = v_bld;
  select site_m_per_px into v_num from public.office_projects where project_id = v_grid;
  if v_json->0->>0 <> '10' or (v_json->0->>1)::numeric <> 20 or v_num <> 0.2 then
    raise exception 'CHECK FAILED: scale keeps pixels (% at %)', v_json, v_num;
  end if;
  n := n + 1;

  -- needs import: a grid compound with towers cannot take an image through replace
  v_ok := false;
  begin
    perform public.office_replace_site_image(v_grid, 'https://x.invalid/a.png', 2000, 1000);
  exception when others then v_ok := sqlerrm like 'OFFICE:needs_import%';
  end;
  if not v_ok then raise exception 'CHECK FAILED: needs import'; end if;
  n := n + 1;

  -- import keeps metres: point (10,20) at 0.2 m/px is (2 m, 4 m); at 0.1 m/px +dx 5 → (25, 40)
  perform public.office_import_site_image(v_grid, 'https://x.invalid/a.png', 3000, 2000, 0.1, 5, 0);
  select footprint into v_json from public.buildings where id = v_bld;
  select site_scale_calibrated, site_m_per_px into v_b, v_num from public.office_projects where project_id = v_grid;
  if (v_json->0->>0)::numeric <> 25 or (v_json->0->>1)::numeric <> 40 or not v_b or v_num <> 0.1 then
    raise exception 'CHECK FAILED: import keeps metres (% , scale %, calibrated %)', v_json->0, v_num, v_b;
  end if;
  n := n + 1;

  -- first image on an empty compound is stored as is, scale still a guess
  perform public.office_replace_site_image(v_img, 'https://x.invalid/b.png', 1000, 500);
  select site_plan_width, site_plan_height into v_w, v_h from public.projects where id = v_img;
  select site_scale_calibrated into v_b from public.office_projects where project_id = v_img;
  if v_w <> 1000 or v_h <> 500 or v_b then
    raise exception 'CHECK FAILED: first image stored (% x %, calibrated %)', v_w, v_h, v_b;
  end if;
  n := n + 1;

  -- grid refused once there is an image
  v_ok := false;
  begin
    perform public.office_set_grid(v_img, 10, 10);
  exception when others then v_ok := sqlerrm like 'OFFICE:has_image%';
  end;
  if not v_ok then raise exception 'CHECK FAILED: grid refused with an image'; end if;
  n := n + 1;

  -- replace rescales outlines: 1000x500 → 2000x1000, (100,100) → (200,200), 0.1 → 0.05
  insert into public.buildings (project_id, company_id, name, footprint, floor_height_m)
    values (v_img, v_co, 'I1', '[[100,100],[300,100],[300,400],[100,400]]', 4) returning id into v_bld2;
  perform public.office_replace_site_image(v_img, 'https://x.invalid/c.png', 2000, 1000);
  select footprint into v_json from public.buildings where id = v_bld2;
  select site_m_per_px into v_num from public.office_projects where project_id = v_img;
  if (v_json->0->>0)::numeric <> 200 or (v_json->0->>1)::numeric <> 200 or v_num <> 0.05 then
    raise exception 'CHECK FAILED: replace rescales outlines (%, scale %)', v_json->0, v_num;
  end if;
  n := n + 1;

  -- aspect refused
  v_ok := false;
  begin
    perform public.office_replace_site_image(v_img, 'https://x.invalid/d.png', 2000, 900);
  exception when others then v_ok := sqlerrm like 'OFFICE:aspect%';
  end;
  if not v_ok then raise exception 'CHECK FAILED: aspect refused'; end if;
  n := n + 1;

  -- move all
  perform public.office_move_all(v_img, 3, -2);
  select footprint into v_json from public.buildings where id = v_bld2;
  if (v_json->0->>0)::numeric <> 203 or (v_json->0->>1)::numeric <> 198 then
    raise exception 'CHECK FAILED: move all (%)', v_json->0;
  end if;
  n := n + 1;

  -- viewer cannot set scale
  perform set_config('request.jwt.claims', json_build_object('sub', v_viewer, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin
    perform public.office_set_scale(v_img, 9);
  exception when insufficient_privilege then v_ok := true;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  select site_m_per_px into v_num from public.office_projects where project_id = v_img;
  if not v_ok or v_num <> 0.05 then raise exception 'CHECK FAILED: viewer cannot set scale'; end if;
  n := n + 1;

  -- ── Tower checks (Task 2) ────────────────────────────────────────────────────

  perform set_config('role', 'postgres', true);
  raise exception 'OFFICE PHASE 3: ALL % CHECKS PASSED', n;
end $$;
