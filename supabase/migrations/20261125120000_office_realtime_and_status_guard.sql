-- Managed office, Phase 6 (owner decisions L1, L2; design
-- docs/superpowers/specs/2026-11-25-phase-6-live-status-design.md).
--
-- 1. Live status: office_units joins the realtime publication. ONLY office_units —
--    publishing units would switch on the residential site view's live status on
--    production at once (owner, 25 Nov 2026: office units only). office_units holds
--    public facts only; RLS still decides who receives each change.
-- 2. Guard: an office unit's residential status (units.status) follows its office
--    status through office_units_sync_unit_status. Any other change — residential
--    inventory, bulk edit, mapping, a script — is refused, so the two never drift.

do $pub$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'office_units') then
    alter publication supabase_realtime add table public.office_units;
  end if;
end $pub$;

create or replace function private.units_guard_office_status()
returns trigger
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
begin
  -- pg_trigger_depth() = 1: this update was not issued by another trigger (the sync
  -- trigger's own update of units runs at depth 2 and passes).
  if new.status is distinct from old.status
     and pg_trigger_depth() = 1
     and exists (select 1 from projects p where p.id = new.project_id and p.kind = 'managed_office') then
    raise exception 'OFFICE:status_via_office' using errcode = 'P0001';
  end if;
  return new;
end $function$;

drop trigger if exists units_guard_office_status on public.units;
create trigger units_guard_office_status
  before update of status on public.units
  for each row
  execute function private.units_guard_office_status();
