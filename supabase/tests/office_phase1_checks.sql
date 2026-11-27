-- Managed office, Phase 1 database checks (docs/superpowers/plans/2026-11-23-phase-1-foundations.md, Task 3).
--
-- Safe to run on the LIVE database: everything happens inside one DO block that
-- ALWAYS ends by raising an exception, so the whole transaction is rolled back
-- and nothing it creates is ever committed.
--   Success: the error text is  OFFICE PHASE 1: ALL 18 CHECKS PASSED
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
  v_other  uuid := gen_random_uuid();
  v_co uuid; v_co2 uuid; v_proj uuid; v_block uuid; v_bld uuid; v_floor uuid;
  v_unit uuid; v_unit2 uuid; v_lease uuid;
  v_cnt int; v_rows int; v_txt text; v_ok boolean;
  s public.office_status;
begin
  -- ── Setup (as postgres; residential tables bypass RLS for their owner) ──────
  insert into auth.users (id, email) values
    (v_owner,  'zz-owner@office-check.invalid'),
    (v_editor, 'zz-editor@office-check.invalid'),
    (v_viewer, 'zz-viewer@office-check.invalid'),
    (v_other,  'zz-other@office-check.invalid');
  insert into public.companies (slug, name) values ('zz-office-check', 'ZZ Office Check') returning id into v_co;
  insert into public.companies (slug, name) values ('zz-office-other', 'ZZ Other Co') returning id into v_co2;
  insert into public.members (id, company_id, email, is_owner) values
    (v_owner,  v_co,  'zz-owner@office-check.invalid',  true),
    (v_editor, v_co,  'zz-editor@office-check.invalid', false),
    (v_viewer, v_co,  'zz-viewer@office-check.invalid', false),
    (v_other,  v_co2, 'zz-other@office-check.invalid',  true);

  -- 1 owner_creates_office_draft ------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  insert into public.projects (company_id, slug, name, kind, map_view_enabled, identifier_pattern)
    values (v_co, 'zz-office', 'ZZ Office', 'managed_office', false, '{building}-{floor}{number}')
    returning id into v_proj;
  insert into public.office_projects (project_id) values (v_proj);
  select count(*) into v_cnt from public.office_projects where project_id = v_proj and company_id = v_co;
  if v_cnt <> 1 then raise exception 'CHECK FAILED: owner_creates_office_draft (rows=%)', v_cnt; end if;
  n := n + 1;
  perform set_config('role', 'postgres', true);

  -- Structure, roles and a second unit (as postgres)
  insert into public.project_members (project_id, member_id, role) values
    (v_proj, v_editor, 'editor'), (v_proj, v_viewer, 'viewer');
  insert into public.blocks (project_id, company_id, name) values (v_proj, v_co, 'B1') returning id into v_block;
  insert into public.buildings (project_id, company_id, block_id, name) values (v_proj, v_co, v_block, 'T1') returning id into v_bld;
  insert into public.floors (building_id, project_id, company_id, level, label, kind)
    values (v_bld, v_proj, v_co, 3, '03', 'office') returning id into v_floor;
  insert into public.units (project_id, company_id, building_id, floor_id, number, identifier, area_sqft)
    values (v_proj, v_co, v_bld, v_floor, '01', 'x', 1200) returning id into v_unit;
  insert into public.units (project_id, company_id, building_id, floor_id, number, identifier, area_sqft)
    values (v_proj, v_co, v_bld, v_floor, '02', 'y', 800) returning id into v_unit2;

  -- Editor fills in the office side rows
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  insert into public.office_buildings (building_id) values (v_bld);
  insert into public.office_floors (floor_id) values (v_floor);
  insert into public.office_units (unit_id, seat_capacity, asking_rent, asking_rent_basis)
    values (v_unit, 10, 100, 'per_seat_month');
  insert into public.office_leases (unit_id, client_name, seats, start_date)
    values (v_unit, 'Acme', 6, current_date - 10) returning id into v_lease;
  insert into public.office_lease_documents (lease_id, display_name, file_path)
    values (v_lease, 'Agreement', 'zz/agreement.pdf');

  -- 10 ownership_copied_from_parent (forged ids are overwritten from the parent)
  insert into public.office_blocks (block_id, project_id, company_id)
    values (v_block, gen_random_uuid(), v_co2);
  perform set_config('role', 'postgres', true);
  select count(*) into v_cnt from public.office_blocks
   where block_id = v_block and project_id = v_proj and company_id = v_co;
  if v_cnt <> 1 then raise exception 'CHECK FAILED: ownership_copied_from_parent'; end if;
  n := n + 1;

  -- 2 anon_reads_no_leases (no grant at all, or zero rows) ----------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  v_ok := false;
  begin
    select count(*) into v_cnt from public.office_leases;
    v_ok := (v_cnt = 0);
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: anon_reads_no_leases'; end if;
  begin
    select count(*) into v_cnt from public.office_lease_documents;
    v_ok := (v_cnt = 0);
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: anon_reads_no_leases (documents)'; end if;
  n := n + 1;

  -- 5 anon_reads_published_units_only (part 1: draft) -----------------------------
  select count(*) into v_cnt from public.office_units where unit_id = v_unit;
  if v_cnt <> 0 then raise exception 'CHECK FAILED: anon_reads_published_units_only (draft visible)'; end if;
  perform set_config('role', 'postgres', true);
  update public.projects set is_published = true where id = v_proj;
  perform set_config('role', 'anon', true);
  select count(*) into v_cnt from public.office_units where unit_id = v_unit;
  if v_cnt <> 1 then raise exception 'CHECK FAILED: anon_reads_published_units_only (published hidden)'; end if;
  n := n + 1;

  -- 3 viewer_reads_no_leases -----------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_viewer, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.office_leases;
  if v_cnt <> 0 then raise exception 'CHECK FAILED: viewer_reads_no_leases (leases=%)', v_cnt; end if;
  select count(*) into v_cnt from public.office_lease_documents;
  if v_cnt <> 0 then raise exception 'CHECK FAILED: viewer_reads_no_leases (documents=%)', v_cnt; end if;
  n := n + 1;

  -- 6 viewer_rent_change_refused ---------------------------------------------------
  v_ok := false;
  begin
    update public.office_units set asking_rent = 200 where unit_id = v_unit;
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: viewer_rent_change_refused'; end if;
  n := n + 1;

  -- 7 viewer_status_change_ok --------------------------------------------------------
  update public.office_units set office_status = 'occupied' where unit_id = v_unit;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'CHECK FAILED: viewer_status_change_ok (rows=%)', v_rows; end if;
  n := n + 1;

  -- 8 viewer_status_with_unchanged_fields_ok ----------------------------------------
  update public.office_units set office_status = 'reserved', asking_rent = 100, seat_capacity = 10
   where unit_id = v_unit;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'CHECK FAILED: viewer_status_with_unchanged_fields_ok (rows=%)', v_rows; end if;
  n := n + 1;

  -- 4 editor_reads_leases ------------------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.office_leases;
  if v_cnt <> 1 then raise exception 'CHECK FAILED: editor_reads_leases (leases=%)', v_cnt; end if;
  n := n + 1;

  -- 9 status_syncs_units -------------------------------------------------------------
  foreach s in array array['available','reserved','occupied','notice','blocked']::public.office_status[] loop
    update public.office_units set office_status = s where unit_id = v_unit;
    select status::text into v_txt from public.units where id = v_unit;
    if v_txt <> (case s when 'available' then 'available' when 'reserved' then 'negotiation'
                        when 'occupied' then 'booked' when 'notice' then 'booked' else 'blocked' end) then
      raise exception 'CHECK FAILED: status_syncs_units (% -> %)', s, v_txt;
    end if;
  end loop;
  n := n + 1;

  -- 12 seat_capacity_enforced (capacity 10, a current lease holds 6) ------------------
  v_ok := false;
  begin
    insert into public.office_leases (unit_id, client_name, seats, start_date)
      values (v_unit, 'Too big', 5, current_date);
  exception when check_violation then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: seat_capacity_enforced (5 more allowed)'; end if;
  insert into public.office_leases (unit_id, client_name, seats, start_date)
    values (v_unit, 'Fits', 4, current_date);
  n := n + 1;

  -- 13 lease_without_seats_or_dates_ok -----------------------------------------------
  insert into public.office_leases (unit_id, client_name) values (v_unit, 'Pending paperwork');
  n := n + 1;

  -- 16 edit_on_overbooked_unit_ok (capacity lowered under 10 leased seats) ------------
  -- Since the Phase 4 capacity guard (office_units_d_check_capacity) a capacity can no longer be
  -- lowered under the seats let, so the overbooked state — which can still arise when a
  -- future-dated lease starts — is set up here with that one guard switched off.
  perform set_config('role', 'postgres', true);
  alter table public.office_units disable trigger office_units_d_check_capacity;
  update public.office_units set seat_capacity = 8 where unit_id = v_unit;
  alter table public.office_units enable trigger office_units_d_check_capacity;
  perform set_config('role', 'authenticated', true);
  update public.office_leases set notes = 'Called about renewal', notice_given_on = current_date
   where id = v_lease;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'CHECK FAILED: edit_on_overbooked_unit_ok (rows=%)', v_rows; end if;
  n := n + 1;

  -- 17 seat_increase_still_refused -----------------------------------------------------
  v_ok := false;
  begin
    update public.office_leases set seats = 7 where id = v_lease;
  exception when check_violation then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: seat_increase_still_refused'; end if;
  n := n + 1;

  -- 11 invisible_parent_refused (another company's owner) ----------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin
    insert into public.office_units (unit_id, project_id, company_id) values (v_unit2, v_proj, v_co2);
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: invisible_parent_refused'; end if;
  n := n + 1;

  -- 14 unit_delete_with_lease_refused ------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin
    delete from public.units where id = v_unit;
  exception when foreign_key_violation then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: unit_delete_with_lease_refused'; end if;
  n := n + 1;

  -- 15 project_delete_with_leases_ok ---------------------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  delete from public.projects where id = v_proj;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'CHECK FAILED: project_delete_with_leases_ok (rows=%)', v_rows; end if;
  perform set_config('role', 'postgres', true);
  select (select count(*) from public.office_projects where project_id = v_proj)
       + (select count(*) from public.office_blocks where project_id = v_proj)
       + (select count(*) from public.office_buildings where project_id = v_proj)
       + (select count(*) from public.office_floors where project_id = v_proj)
       + (select count(*) from public.office_units where project_id = v_proj)
       + (select count(*) from public.office_leases where project_id = v_proj)
       + (select count(*) from public.office_lease_documents where project_id = v_proj)
    into v_cnt;
  if v_cnt <> 0 then raise exception 'CHECK FAILED: project_delete_with_leases_ok (% office rows left)', v_cnt; end if;
  n := n + 1;

  -- 18 office_create_project_atomic: one call creates both rows; a refusal creates none
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  v_proj := public.office_create_project(v_co, 'ZZ Two', 'zz-office-two', null, null, null, null);
  select count(*) into v_cnt from public.projects
   where id = v_proj and kind = 'managed_office' and not map_view_enabled and not is_published
     and identifier_pattern = '{building}-{floor}{number}';
  if v_cnt <> 1 then raise exception 'CHECK FAILED: office_create_project_atomic (project row)'; end if;
  select count(*) into v_cnt from public.office_projects where project_id = v_proj and company_id = v_co;
  if v_cnt <> 1 then raise exception 'CHECK FAILED: office_create_project_atomic (office row)'; end if;
  v_ok := false;
  begin
    perform public.office_create_project(v_co, 'Dup', 'zz-office-two', null, null, null, null);
  exception when unique_violation then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: office_create_project_atomic (duplicate allowed)'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin
    perform public.office_create_project(v_co, 'Editor try', 'zz-office-ed', null, null, null, null);
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: office_create_project_atomic (non-owner allowed)'; end if;
  perform set_config('role', 'postgres', true);
  select count(*) into v_cnt from public.office_projects where company_id = v_co;
  if v_cnt <> 1 then raise exception 'CHECK FAILED: office_create_project_atomic (% office rows)', v_cnt; end if;
  n := n + 1;

  raise exception 'OFFICE PHASE 1: ALL % CHECKS PASSED', n;
end
$$;
