-- Managed office, Phase 1 review fixes. Replaces/adds office-owned objects only.
--
-- 1. public.office_create_project: creates the projects row and its
--    office_projects row in ONE transaction, so no failure can leave an office
--    project without its settings. SECURITY INVOKER: the caller's RLS decides
--    (projects_owner_insert = staff or the company owner).
-- 2. private.office_leases_check_seats: on UPDATE, a lease that does not get
--    worse (same unit, seats not increased, already current) is no longer
--    re-judged, so notes, contacts or a notice can be recorded on a unit that
--    became over-booked (capacity lowered, a future lease starting).

create or replace function public.office_create_project(
  p_company_id  uuid,
  p_name        text,
  p_slug        text,
  p_description text    default null,
  p_rera_number text    default null,
  p_latitude    numeric default null,
  p_longitude   numeric default null
)
returns uuid
language plpgsql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_id uuid;
begin
  insert into projects (
    company_id, name, slug, kind, description, rera_number, latitude, longitude,
    identifier_pattern, is_published, map_view_enabled
  ) values (
    p_company_id, p_name, p_slug, 'managed_office', p_description, p_rera_number, p_latitude, p_longitude,
    '{building}-{floor}{number}', false, false
  )
  returning id into v_id;

  insert into office_projects (project_id) values (v_id);
  return v_id;
end $function$;

revoke all on function public.office_create_project(uuid, text, text, text, text, numeric, numeric)
  from public, anon, authenticated;
grant execute on function public.office_create_project(uuid, text, text, text, text, numeric, numeric)
  to authenticated, service_role;

create or replace function private.office_leases_check_seats()
returns trigger
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_cap  int;
  v_used int;
begin
  if new.seats is null then
    return new;
  end if;
  if not ((new.start_date is null or new.start_date <= current_date)
          and (new.end_date is null or new.end_date >= current_date)) then
    return new;
  end if;

  -- An edit that does not make the unit fuller is always allowed.
  if tg_op = 'UPDATE' then
    if new.unit_id = old.unit_id
       and old.seats is not null
       and new.seats <= old.seats
       and (old.start_date is null or old.start_date <= current_date)
       and (old.end_date is null or old.end_date >= current_date) then
      return new;
    end if;
  end if;

  select ou.seat_capacity into v_cap from office_units ou where ou.unit_id = new.unit_id;
  if v_cap is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('office_seats:' || new.unit_id::text, 0));

  select coalesce(sum(l.seats), 0) into v_used
    from office_leases l
   where l.unit_id = new.unit_id
     and l.id <> new.id
     and (l.start_date is null or l.start_date <= current_date)
     and (l.end_date is null or l.end_date >= current_date);

  if v_used + new.seats > v_cap then
    raise exception 'This lease needs % seat(s) but only % of % are free.',
      new.seats, greatest(v_cap - v_used, 0), v_cap
      using errcode = '23514';
  end if;
  return new;
end $function$;
