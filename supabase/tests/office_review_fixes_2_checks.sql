-- Managed office: checks for the 1 Dec 2026 review fixes (migration 20261201120000_office_review_fixes_2.sql).
--
-- Safe to run on the LIVE database: everything happens inside one DO block that ALWAYS ends by raising an
-- exception, so the whole transaction is rolled back and nothing it creates is ever committed. It never touches
-- the Manyata demo.
--   Success: the error text is  OFFICE REVIEW FIXES 2: ALL <n> CHECKS PASSED
--   Failure: the error text is  CHECK FAILED: <name> ...  (or the underlying error)
--
-- Run as `postgres` (e.g. the Supabase MCP execute_sql tool). Identities are switched with
-- set_config('role') + request.jwt.claims, the way PostgREST does.

do $$
declare
  n        int := 0;
  v_owner  uuid := gen_random_uuid();
  v_editor uuid := gen_random_uuid();
  v_co uuid; v_p uuid; v_t uuid; v_f10 uuid; v_f100 uuid; v_ids uuid[]; v_txt text; v_ok boolean;
  v_src text;
begin
  -- ── Setup (as postgres) ──────────────────────────────────────────────────────
  insert into auth.users (id, email) values
    (v_owner,  'zz-owner@office-rf2.invalid'),
    (v_editor, 'zz-editor@office-rf2.invalid');
  insert into public.companies (slug, name) values ('zz-office-rf2', 'ZZ Office RF2') returning id into v_co;
  insert into public.members (id, company_id, email, is_owner) values
    (v_owner,  v_co, 'zz-owner@office-rf2.invalid',  true),
    (v_editor, v_co, 'zz-editor@office-rf2.invalid', false);
  insert into public.projects (company_id, slug, name, kind, map_view_enabled, identifier_pattern)
    values (v_co, 'zz-rf2', 'ZZ RF2', 'managed_office', false, '{number}') returning id into v_p;
  insert into public.office_projects (project_id) values (v_p);
  insert into public.project_members (project_id, member_id, role) values (v_p, v_editor, 'editor');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated')::text, true);

  -- 1. Unit names keep every floor digit: level 10 and level 100 no longer collide.
  v_t := public.office_create_tower(v_p, null, 'Tall', 'tower', '[[0,0],[200,0],[200,300],[0,300]]', 4, 0, 101);
  perform public.office_set_tower_code(v_t, 'C4');
  select id into v_f10 from public.floors where building_id = v_t and level = 10;
  select id into v_f100 from public.floors where building_id = v_t and level = 100;
  perform public.office_create_units(v_f10, '[{"nn":"01","polygon":[[0,0],[100,0],[100,100],[0,100]],"unit_type":"suite"}]');
  v_ids := public.office_create_units(v_f100, '[{"nn":"01","polygon":[[0,0],[100,0],[100,100],[0,100]],"unit_type":"suite"}]');
  select number into v_txt from public.units where id = v_ids[1];
  if v_txt <> 'C4-10001' then raise exception 'CHECK FAILED: level 100 unit name (got %)', v_txt; end if;
  if (select number from public.units where floor_id = v_f10) <> 'C4-1001' then
    raise exception 'CHECK FAILED: level 10 unit name';
  end if;
  n := n + 1;

  -- 2. "Today" for leases is the calendar day in India.
  if private.office_today() <> (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'CHECK FAILED: office_today is the India date';
  end if;
  n := n + 1;

  -- 3. Both seat triggers use it, and the seat check locks before it reads the capacity.
  perform set_config('role', 'postgres', true);
  select prosrc into v_src from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'private' and p.proname = 'office_leases_check_seats';
  if v_src not ilike '%office_today()%' or v_src ilike '%current_date%'
     or strpos(v_src, 'pg_advisory_xact_lock') = 0
     or strpos(v_src, 'pg_advisory_xact_lock') > strpos(v_src, 'seat_capacity into v_cap') then
    raise exception 'CHECK FAILED: seat check uses the India date and locks before reading capacity';
  end if;
  select prosrc into v_src from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'private' and p.proname = 'office_units_check_capacity';
  if v_src not ilike '%office_today()%' or v_src ilike '%current_date%'
     or strpos(v_src, 'pg_advisory_xact_lock') = 0 then
    raise exception 'CHECK FAILED: capacity guard uses the India date and takes the seat lock';
  end if;
  perform set_config('role', 'authenticated', true);
  n := n + 1;

  -- 4. A lease starting today (India) counts against the seats.
  update public.office_units set seat_capacity = 10 where unit_id = v_ids[1];
  insert into public.office_leases (unit_id, client_name, seats, start_date) values (v_ids[1], 'A', 8, private.office_today());
  v_ok := false;
  begin
    insert into public.office_leases (unit_id, client_name, seats, start_date) values (v_ids[1], 'B', 5, private.office_today());
  exception when check_violation then v_ok := true;
  end;
  if not v_ok then raise exception 'CHECK FAILED: a lease starting today counts against the seats'; end if;
  n := n + 1;

  -- 5. A tower with units cannot become an amenity.
  v_ok := false;
  begin
    perform public.office_update_tower(v_t, 'Tall', null, 'amenity', '[[0,0],[200,0],[200,300],[0,300]]', 4);
  exception when others then v_ok := sqlerrm like 'OFFICE:amenity_has_units%';
  end;
  if not v_ok or (select kind::text from public.buildings where id = v_t) <> 'tower' then
    raise exception 'CHECK FAILED: a tower with units cannot become an amenity';
  end if;
  n := n + 1;

  -- 6. Outlines must be arrays of [number, number].
  v_ok := false;
  begin
    perform public.office_update_tower(v_t, 'Tall', null, 'tower', '[[0,0],[null,5],[5,5]]', 4);
  exception when others then v_ok := sqlerrm like 'OFFICE:bad_outline%';
  end;
  if not v_ok then raise exception 'CHECK FAILED: a null corner is refused'; end if;
  v_ok := false;
  begin
    perform public.office_update_tower(v_t, 'Tall', null, 'tower', '[[0,0],[1],[5,5]]', 4);
  exception when others then v_ok := sqlerrm like 'OFFICE:bad_outline%';
  end;
  if not v_ok then raise exception 'CHECK FAILED: a one-number corner is refused'; end if;
  perform public.office_update_tower(v_t, 'Tall', null, 'tower', '[[0,0],[210,0],[210,300],[0,300]]', 4);
  n := n + 1;

  perform set_config('role', 'postgres', true);
  raise exception 'OFFICE REVIEW FIXES 2: ALL % CHECKS PASSED', n;
end $$;
