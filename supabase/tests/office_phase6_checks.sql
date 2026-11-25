-- Managed office, Phase 6 checks (design 2026-11-25-phase-6-live-status-design.md).
-- Run against live with execute_sql. Always ends with an exception, so nothing is kept.
do $chk$
declare
  v_staff uuid; u1 uuid; u2 uuid; v_res uuid; v_res_status unit_status; v_new unit_status;
  n int := 0; v_status unit_status; v_err text;
begin
  select id into v_staff from members where company_id is null and is_active limit 1;
  select u.id into u1 from units u join projects p on p.id = u.project_id where p.slug = 'manyata-tech-park' order by u.number limit 1;
  select u.id into u2 from units u join projects p on p.id = u.project_id where p.slug = 'manyata-tech-park' order by u.number offset 1 limit 1;
  select u.id, u.status into v_res, v_res_status from units u join projects p on p.id = u.project_id
   where p.kind <> 'managed_office' order by u.id limit 1;
  if v_staff is null or u1 is null or u2 is null or v_res is null then raise exception 'CHECK SETUP FAILED: missing fixtures'; end if;

  -- 1. publication = exactly public.office_units
  if (select string_agg(schemaname || '.' || tablename, ',') from pg_publication_tables where pubname = 'supabase_realtime') is distinct from 'public.office_units' then
    raise exception 'CHECK 1 FAILED: publication is %', (select string_agg(schemaname || '.' || tablename, ',') from pg_publication_tables where pubname = 'supabase_realtime');
  end if;
  n := n + 1;

  -- 2. as postgres: a direct residential status change on an office unit is refused
  begin
    update units set status = 'sold' where id = u1;
    raise exception 'CHECK 2 FAILED: direct status change was allowed';
  exception when others then
    if sqlerrm <> 'OFFICE:status_via_office' then raise exception 'CHECK 2 FAILED: %', sqlerrm; end if;
  end;
  n := n + 1;

  -- 3. as an editor (platform staff, authenticated): a bulk status change on office units is refused
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_staff::text, true);
    execute 'set local role authenticated';
    update units set status = 'available' where id in (u1, u2);
    raise exception 'CHECK 3 FAILED: bulk status change was allowed';
  exception when others then
    if sqlerrm <> 'OFFICE:status_via_office' then raise exception 'CHECK 3 FAILED: %', sqlerrm; end if;
  end;
  execute 'reset role';
  n := n + 1;

  -- 4. changing the office status still updates the residential status (sync trigger passes the guard)
  alter table public.office_units disable trigger office_units_c_guard_viewer;
  update office_units set office_status = 'blocked' where unit_id = u1;
  alter table public.office_units enable trigger office_units_c_guard_viewer;
  select status into v_status from units where id = u1;
  if v_status is distinct from 'blocked' then raise exception 'CHECK 4 FAILED: units.status is %', v_status; end if;
  n := n + 1;

  -- 5. a residential unit's status still changes freely
  v_new := case when v_res_status = 'available' then 'blocked'::unit_status else 'available'::unit_status end;
  alter table public.units disable trigger units_guard_viewer;
  update units set status = v_new where id = v_res;
  alter table public.units enable trigger units_guard_viewer;
  if (select status from units where id = v_res) is distinct from v_new then raise exception 'CHECK 5 FAILED'; end if;
  n := n + 1;

  -- 6. other columns of an office unit are not refused by this guard
  alter table public.units disable trigger units_guard_viewer;
  begin
    update units set area_sqft = area_sqft where id = u2;
  exception when others then
    raise exception 'CHECK 6 FAILED: %', sqlerrm;
  end;
  alter table public.units enable trigger units_guard_viewer;
  n := n + 1;

  raise exception 'PHASE 6 CHECKS: all % passed', n;
end $chk$;
