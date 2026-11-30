-- Managed office: database fixes from the whole-app code review (1 Dec 2026).
-- Checks: supabase/tests/office_review_fixes_2_checks.sql.
--
-- 1. Unit names on floors 100 and up: lpad(level, 2, '0') CUTS longer strings, so level 100 named its units as
--    level 10 ('C4-1001' twice → OFFICE:duplicate_unit) while the app named them 'C4-10001'. Two digits at least,
--    never cut — the same rule as lib/office/units.ts.
-- 2. "Today" for leases is the calendar day in India (private.office_today()), not UTC's current_date: between
--    00:00 and 05:30 IST a lease starting today did not count as current, so its seats escaped the seat check.
-- 3. The seat check and the capacity guard take the SAME per-unit lock before reading: a new lease and a capacity
--    cut committing at the same time could each miss the other and over-book the unit.
-- 4. A tower with units cannot become an amenity: its units would stay lettable on the public page.
-- 5. Outlines must be arrays of [number, number]: only the length was checked, so null corners got stored.

-- ── 1 · Unit names ────────────────────────────────────────────────────────────
create or replace function private.office_unit_name(p_code text, p_level int, p_nn text)
returns text
language sql
immutable
set search_path to 'public', 'private', 'pg_temp'
as $$
  select upper(p_code) || '-'
         || case when p_level < 0 then 'B' || (-p_level)::text
                 when p_level < 10 then '0' || p_level::text
                 else p_level::text end
         || upper(p_nn)
$$;

-- ── 2 · Today, in India ───────────────────────────────────────────────────────
create or replace function private.office_today()
returns date
language sql
stable
set search_path to 'public', 'private', 'pg_temp'
as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

revoke all on function private.office_today() from public;
grant execute on function private.office_today() to authenticated, service_role;

comment on function private.office_today() is
  'The business calendar day (Asia/Kolkata) for lease dates; the app uses the same zone (lib/business-day.ts).';

-- ── 2 + 3 · Seat check and capacity guard ─────────────────────────────────────
create or replace function private.office_leases_check_seats()
returns trigger
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_cap   int;
  v_used  int;
  v_today date := private.office_today();
begin
  if new.seats is null then
    return new;
  end if;
  if not ((new.start_date is null or new.start_date <= v_today)
          and (new.end_date is null or new.end_date >= v_today)) then
    return new;
  end if;

  -- An edit that does not make the unit fuller is always allowed.
  if tg_op = 'UPDATE' then
    if new.unit_id = old.unit_id
       and old.seats is not null
       and new.seats <= old.seats
       and (old.start_date is null or old.start_date <= v_today)
       and (old.end_date is null or old.end_date >= v_today) then
      return new;
    end if;
  end if;

  -- Lock first, then read: the capacity guard takes the same lock, so neither can miss the other's change.
  perform pg_advisory_xact_lock(hashtextextended('office_seats:' || new.unit_id::text, 0));

  select ou.seat_capacity into v_cap from office_units ou where ou.unit_id = new.unit_id;
  if v_cap is null then
    return new;
  end if;

  select coalesce(sum(l.seats), 0) into v_used
    from office_leases l
   where l.unit_id = new.unit_id
     and l.id <> new.id
     and (l.start_date is null or l.start_date <= v_today)
     and (l.end_date is null or l.end_date >= v_today);

  if v_used + new.seats > v_cap then
    raise exception 'This lease needs % seat(s) but only % of % are free.',
      new.seats, greatest(v_cap - v_used, 0), v_cap
      using errcode = '23514';
  end if;
  return new;
end $function$;

create or replace function private.office_units_check_capacity()
returns trigger
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_used  int;
  v_today date := private.office_today();
begin
  if new.seat_capacity is null then
    return new;
  end if;
  -- The same per-unit lock as the seat check: a lease saved at the same moment is counted.
  perform pg_advisory_xact_lock(hashtextextended('office_seats:' || new.unit_id::text, 0));
  select coalesce(sum(l.seats), 0) into v_used
    from office_leases l
   where l.unit_id = new.unit_id
     and l.seats is not null
     and (l.start_date is null or l.start_date <= v_today)
     and (l.end_date is null or l.end_date >= v_today);
  if v_used > new.seat_capacity then
    raise exception 'This unit has % seat(s) let in current leases, so its capacity cannot go below that.', v_used
      using errcode = 'P0001';
  end if;
  return new;
end $function$;

-- ── 5 · Outlines are arrays of [number, number] ───────────────────────────────
create or replace function private.office_check_outline(p jsonb)
returns void
language plpgsql
immutable
set search_path to 'public', 'private', 'pg_temp'
as $function$
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) < 3 then
    raise exception 'OFFICE:bad_outline' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p) as e(pt)
     where jsonb_typeof(pt) <> 'array' or jsonb_array_length(pt) <> 2
        or jsonb_typeof(pt->0) <> 'number' or jsonb_typeof(pt->1) <> 'number'
  ) then
    raise exception 'OFFICE:bad_outline' using errcode = 'P0001';
  end if;
end $function$;

-- ── 4 · A tower with units cannot become an amenity ───────────────────────────
create or replace function public.office_update_tower(p_building uuid, p_name text, p_block uuid, p_kind building_kind, p_footprint jsonb, p_floor_height_m numeric)
returns void
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_proj uuid; r record;
begin
  select project_id into v_proj from buildings where id = p_building;
  perform private.office_require_write(v_proj);
  perform private.office_check_outline(p_footprint);
  if p_block is not null and not exists (select 1 from blocks where id = p_block and project_id = v_proj) then
    raise exception 'OFFICE:bad_block' using errcode = 'P0001';
  end if;
  if p_kind = 'amenity' and exists (select 1 from units where building_id = p_building) then
    raise exception 'OFFICE:amenity_has_units' using errcode = 'P0001';
  end if;
  update buildings
     set name = btrim(p_name), block_id = p_block, kind = coalesce(p_kind, kind), footprint = p_footprint,
         floor_height_m = p_floor_height_m, is_sellable = coalesce(p_kind, kind) <> 'amenity'
   where id = p_building;
  update floors
     set kind = case when p_kind = 'amenity' then 'amenity'::floor_kind else 'office'::floor_kind end
   where building_id = p_building and kind in ('office', 'amenity');
  for r in select id from floors where building_id = p_building and outline is null loop
    perform private.office_refit_plan(r.id);
  end loop;
end $function$;
