-- Managed office, Phase 4 review fix: a unit's seat capacity cannot drop below the
-- seats already let in its current leases. The Phase 1 seat check guards lease
-- writes; this guards the other side (the unit form). Same "current" rule as
-- private.office_leases_check_seats: no start date counts as started.

create or replace function private.office_units_check_capacity()
returns trigger
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare v_used int;
begin
  if new.seat_capacity is null then
    return new;
  end if;
  select coalesce(sum(l.seats), 0) into v_used
    from office_leases l
   where l.unit_id = new.unit_id
     and l.seats is not null
     and (l.start_date is null or l.start_date <= current_date)
     and (l.end_date is null or l.end_date >= current_date);
  if v_used > new.seat_capacity then
    raise exception 'This unit has % seat(s) let in current leases, so its capacity cannot go below that.', v_used
      using errcode = 'P0001';
  end if;
  return new;
end $function$;

drop trigger if exists office_units_d_check_capacity on public.office_units;
create trigger office_units_d_check_capacity
  before update of seat_capacity on public.office_units
  for each row
  when (new.seat_capacity is distinct from old.seat_capacity)
  execute function private.office_units_check_capacity();
