-- Managed office, Phase 4 database checks (docs/superpowers/plans/2026-11-24-phase-4-units-leases.md, Tasks 1–2).
--
-- Safe to run on the LIVE database: one DO block that ALWAYS ends by raising, so
-- everything is rolled back. Never edits the Manyata demo (only reads it).
--   Success: OFFICE PHASE 4: ALL <n> CHECKS PASSED
--   Failure: CHECK FAILED: <name> ...  (or the underlying error)
-- Run as `postgres`; identities switched with set_config('role') + request.jwt.claims.

do $$
declare
  n        int := 0;
  v_owner  uuid := gen_random_uuid();
  v_editor uuid := gen_random_uuid();
  v_viewer uuid := gen_random_uuid();
  v_other  uuid := gen_random_uuid();
  v_co uuid; v_co2 uuid; v_proj uuid; v_t uuid; v_f3 uuid; v_f4 uuid;
  v_ids uuid[]; v_u uuid; v_u2 uuid; v_lease uuid; v_lease2 uuid;
  v_txt text; v_ok boolean; v_num numeric; v_cnt int;
begin
  -- ── Setup (as postgres) ────────────────────────────────────────────────────
  insert into auth.users (id, email) values
    (v_owner, 'zz-owner@office-p4.invalid'), (v_editor, 'zz-editor@office-p4.invalid'),
    (v_viewer, 'zz-viewer@office-p4.invalid'), (v_other, 'zz-other@office-p4.invalid');
  insert into public.companies (slug, name) values ('zz-office-p4', 'ZZ Office P4') returning id into v_co;
  insert into public.companies (slug, name) values ('zz-office-p4b', 'ZZ Other P4') returning id into v_co2;
  insert into public.members (id, company_id, email, is_owner) values
    (v_owner, v_co, 'zz-owner@office-p4.invalid', true), (v_editor, v_co, 'zz-editor@office-p4.invalid', false),
    (v_viewer, v_co, 'zz-viewer@office-p4.invalid', false), (v_other, v_co2, 'zz-other@office-p4.invalid', true);
  insert into public.projects (company_id, slug, name, kind, map_view_enabled, identifier_pattern)
    values (v_co, 'zz-p4', 'ZZ P4', 'managed_office', false, '{number}') returning id into v_proj;
  insert into public.office_projects (project_id) values (v_proj);
  insert into public.project_members (project_id, member_id, role) values (v_proj, v_editor, 'editor'), (v_proj, v_viewer, 'viewer');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  v_t := public.office_create_tower(v_proj, null, 'Tower One', 'tower', '[[0,0],[200,0],[200,300],[0,300]]', 4, 0, 6);
  select id into v_f3 from public.floors where building_id = v_t and level = 3;
  select id into v_f4 from public.floors where building_id = v_t and level = 4;

  -- ── Unit checks (Task 1) ───────────────────────────────────────────────────

  -- units need a tower code
  v_ok := false;
  begin
    perform public.office_create_units(v_f3, '[{"nn":"01","polygon":[[0,0],[200,0],[200,300],[0,300]],"unit_type":"whole_floor"}]');
  exception when others then v_ok := sqlerrm like 'OFFICE:needs_code%';
  end;
  if not v_ok then raise exception 'CHECK FAILED: units need a tower code'; end if;
  n := n + 1;

  -- tower code set
  perform public.office_set_tower_code(v_t, 't1');
  select code into v_txt from public.office_buildings where building_id = v_t;
  if v_txt <> 'T1' then raise exception 'CHECK FAILED: tower code set (%)', v_txt; end if;
  n := n + 1;

  -- whole floor unit named, area 600 m² = 6458 sq ft
  v_ids := public.office_create_units(v_f3, '[{"nn":"01","polygon":[[0,0],[200,0],[200,300],[0,300]],"unit_type":"whole_floor","seat_capacity":10}]');
  v_u := v_ids[1];
  select number || '|' || identifier, area_sqft into v_txt, v_num from public.units where id = v_u;
  if v_txt <> 'T1-0301|T1-0301' or abs(v_num - 6458) > 1 then
    raise exception 'CHECK FAILED: whole floor unit named (%, %)', v_txt, v_num;
  end if;
  n := n + 1;

  -- two suites (halves of level 4)
  v_ids := public.office_create_units(v_f4, '[{"nn":"01","polygon":[[0,0],[100,0],[100,300],[0,300]]},{"nn":"02","polygon":[[100,0],[200,0],[200,300],[100,300]]}]');
  select string_agg(number, ',' order by number), max(area_sqft) - min(area_sqft), min(area_sqft)
    into v_txt, v_num, v_cnt from public.units where floor_id = v_f4;
  if v_txt <> 'T1-0401,T1-0402' or v_num <> 0 or abs(v_cnt - 3229) > 1 then
    raise exception 'CHECK FAILED: two suites (%, spread %, area %)', v_txt, v_num, v_cnt;
  end if;
  v_u2 := v_ids[1];
  n := n + 1;

  -- duplicate refused
  v_ok := false;
  begin
    perform public.office_create_units(v_f4, '[{"nn":"02","polygon":[[0,0],[10,0],[10,10]]}]');
  exception when others then v_ok := sqlerrm like 'OFFICE:duplicate_unit%';
  end;
  if not v_ok then raise exception 'CHECK FAILED: duplicate refused'; end if;
  n := n + 1;

  -- rename unit
  perform public.office_rename_unit(v_u, '05');
  select number into v_txt from public.units where id = v_u;
  if v_txt <> 'T1-0305' then raise exception 'CHECK FAILED: rename unit (%)', v_txt; end if;
  n := n + 1;

  -- tower code renames units
  perform public.office_set_tower_code(v_t, 'A1');
  select string_agg(identifier, ',' order by identifier) into v_txt from public.units where building_id = v_t;
  if v_txt <> 'A1-0305,A1-0401,A1-0402' then raise exception 'CHECK FAILED: tower code renames units (%)', v_txt; end if;
  n := n + 1;

  -- drawn area follows scale (0.1 → 0.2 m/px: four times the area)
  perform public.office_set_scale(v_proj, 0.2);
  select area_sqft into v_num from public.units where id = v_u;
  if abs(v_num - 25833) > 2 then raise exception 'CHECK FAILED: drawn area follows scale (%)', v_num; end if;
  n := n + 1;

  -- typed area kept through a corner edit and a scale change
  update public.office_units set area_is_typed = true where unit_id = v_u2;
  update public.units set area_sqft = 9999 where id = v_u2;
  perform public.office_update_unit_shape(v_u2, '[[0,0],[150,0],[150,600],[0,600]]');
  perform public.office_set_scale(v_proj, 0.1);
  select area_sqft into v_num from public.units where id = v_u2;
  if v_num <> 9999 then raise exception 'CHECK FAILED: typed area kept (%)', v_num; end if;
  n := n + 1;

  -- unit delete refused with leases
  insert into public.office_leases (unit_id, client_name, seats, start_date) values (v_u, 'Acme', 6, current_date) returning id into v_lease;
  v_ok := false;
  begin
    perform public.office_delete_unit(v_u);
  exception when others then v_ok := sqlerrm like 'OFFICE:has_leases%';
  end;
  if not v_ok or not exists (select 1 from public.units where id = v_u) then
    raise exception 'CHECK FAILED: unit delete refused with leases';
  end if;
  n := n + 1;

  -- unit delete works without leases
  select id into v_txt from public.units where floor_id = v_f4 and id <> v_u2 limit 1;
  perform public.office_delete_unit(v_txt::uuid);
  if exists (select 1 from public.units where id = v_txt::uuid) then raise exception 'CHECK FAILED: unit delete works without leases'; end if;
  n := n + 1;

  -- viewer cannot create units
  perform set_config('request.jwt.claims', json_build_object('sub', v_viewer, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin
    perform public.office_create_units(v_f3, '[{"nn":"09","polygon":[[0,0],[10,0],[10,10]]}]');
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: viewer cannot create units'; end if;
  n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);

  -- manyata unchanged (read only, as postgres)
  perform set_config('role', 'postgres', true);
  select count(*) into v_cnt from public.units u join public.projects p on p.id = u.project_id
   where p.slug = 'manyata-tech-park' and u.identifier <> u.number;
  if v_cnt <> 0 then raise exception 'CHECK FAILED: manyata unchanged (% identifiers differ)', v_cnt; end if;
  select count(*) into v_cnt from public.units u join public.projects p on p.id = u.project_id
    join public.office_buildings ob on ob.building_id = u.building_id
   where p.slug = 'manyata-tech-park' and (ob.code is null or split_part(u.number, '-', 1) <> ob.code);
  if v_cnt <> 0 then raise exception 'CHECK FAILED: manyata unchanged (% units off their tower code)', v_cnt; end if;
  select count(*) into v_cnt from public.office_units ou join public.projects p on p.id = ou.project_id
   where p.slug = 'manyata-tech-park' and not ou.area_is_typed;
  if v_cnt <> 0 then raise exception 'CHECK FAILED: manyata unchanged (% areas not typed)', v_cnt; end if;
  n := n + 1;
  perform set_config('role', 'authenticated', true);

  -- ── Storage and lease checks (Task 2) ──────────────────────────────────────
  perform set_config('role', 'postgres', true);
  insert into public.projects (company_id, slug, name, kind, map_view_enabled, identifier_pattern)
    values (v_co, 'zz-p4-other', 'ZZ P4 Other', 'managed_office', false, '{number}') returning id into v_lease2;
  insert into public.office_projects (project_id) values (v_lease2);
  v_txt := v_co::text || '/' || v_proj::text || '/' || v_lease::text || '/agreement.pdf';
  insert into storage.objects (bucket_id, name) values ('lease-documents', v_txt);

  -- editor can read lease file
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from storage.objects where bucket_id = 'lease-documents' and name = v_txt;
  if v_cnt <> 1 then raise exception 'CHECK FAILED: editor can read lease file (%)', v_cnt; end if;
  n := n + 1;

  -- viewer cannot read lease file
  perform set_config('request.jwt.claims', json_build_object('sub', v_viewer, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from storage.objects where bucket_id = 'lease-documents' and name = v_txt;
  if v_cnt <> 0 then raise exception 'CHECK FAILED: viewer cannot read lease file'; end if;
  n := n + 1;

  -- other company cannot read lease file
  perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from storage.objects where bucket_id = 'lease-documents' and name = v_txt;
  if v_cnt <> 0 then raise exception 'CHECK FAILED: other company cannot read lease file'; end if;
  n := n + 1;

  -- anon cannot read lease file
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  v_ok := false;
  begin
    select count(*) into v_cnt from storage.objects where bucket_id = 'lease-documents' and name = v_txt;
    v_ok := (v_cnt = 0);
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: anon cannot read lease file'; end if;
  n := n + 1;

  -- editor cannot write into another project's folder
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin
    insert into storage.objects (bucket_id, name)
      values ('lease-documents', v_co::text || '/' || v_lease2::text || '/x/y.pdf');
  exception when insufficient_privilege or check_violation then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: editor cannot write into another project''s folder'; end if;
  n := n + 1;

  -- seat cap holds on edit (unit capacity 10, current lease 6)
  v_ok := false;
  begin
    insert into public.office_leases (unit_id, client_name, seats, start_date) values (v_u, 'Beta', 5, current_date);
  exception when others then v_ok := sqlerrm like 'This lease needs%';
  end;
  if not v_ok then raise exception 'CHECK FAILED: seat cap holds on edit (new lease)'; end if;
  v_ok := false;
  begin
    update public.office_leases set seats = 11 where id = v_lease;
  exception when others then v_ok := sqlerrm like 'This lease needs%';
  end;
  if not v_ok then raise exception 'CHECK FAILED: seat cap holds on edit (raised seats)'; end if;
  n := n + 1;

  perform set_config('role', 'postgres', true);
  raise exception 'OFFICE PHASE 4: ALL % CHECKS PASSED', n;
end $$;
