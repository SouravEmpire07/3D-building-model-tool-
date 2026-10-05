-- Editing a project's base rate must reprice its units.
--
-- `units.total_price` is the ALL-IN number the public unit page prints as
-- "All-inclusive", and it is a stored column kept in step by triggers:
--
--   · private.units_after_write            — the unit's own area / rate override / floor
--   · private.charge_templates_after_write — any charge moving, for every unit in the project
--
-- `public.projects` had no equivalent, yet `public.unit_effective_rate()` reads
-- `base_rate_per_sqft`, `floor_rise_per_sqft` and `floor_rise_from_level` off
-- that row. So changing the base rate in the admin's Pricing layer left every
-- total_price at the OLD rate — the admin showed one price and the buyer's page
-- another — until something unrelated happened to touch each unit.
--
-- This closes the gap exactly the way the other two do: recompute through
-- `public.unit_total_price()` so the formula stays in one place.

create or replace function private.projects_after_price_change()
returns trigger
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $$
begin
  update units
     set total_price = coalesce(public.unit_total_price(id), 0)
   where project_id = new.id;
  return null;
end $$;

drop trigger if exists projects_after_price_change on public.projects;

create trigger projects_after_price_change
after update of base_rate_per_sqft, floor_rise_per_sqft, floor_rise_from_level
on public.projects
for each row
when (
  new.base_rate_per_sqft       is distinct from old.base_rate_per_sqft
  or new.floor_rise_per_sqft   is distinct from old.floor_rise_per_sqft
  or new.floor_rise_from_level is distinct from old.floor_rise_from_level
)
execute function private.projects_after_price_change();

-- Bring existing rows in line once.
update units u
   set total_price = coalesce(public.unit_total_price(u.id), 0);
