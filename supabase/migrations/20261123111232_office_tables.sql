-- Managed office, Migration 2: types, side tables, access rules, triggers.
-- Spec: docs/managed-office/05-database-schema.md. Additive only: no existing
-- table, column, function or policy is changed. Checks:
-- supabase/tests/office_phase1_checks.sql (runs in a rolled-back transaction).

-- ── Types ────────────────────────────────────────────────────────────────────
create type public.office_status     as enum ('available','reserved','occupied','notice','blocked');
create type public.office_unit_type  as enum ('whole_floor','part_floor','suite','open_seating');
create type public.office_rent_basis as enum ('per_seat_month','per_sqft_month');
create type public.office_fit_out    as enum ('bare_shell','warm_shell','fitted','managed');

-- ── Public-safe tables (readable by anyone once the project is published) ─────
create table public.office_projects (            -- Compound
  project_id    uuid primary key references public.projects(id) on delete cascade,
  company_id    uuid not null references public.companies(id) on delete cascade,
  site_m_per_px numeric not null default 0.1 check (site_m_per_px > 0),
  amenities     text[],
  updated_at    timestamptz not null default now()
);

create table public.office_blocks (              -- Building
  block_id    uuid primary key references public.blocks(id) on delete cascade,
  project_id  uuid not null references public.projects(id) on delete cascade,
  company_id  uuid not null references public.companies(id) on delete cascade,
  description text,
  amenities   text[],
  updated_at  timestamptz not null default now()
);

create table public.office_buildings (           -- Tower
  building_id     uuid primary key references public.buildings(id) on delete cascade,
  project_id      uuid not null references public.projects(id) on delete cascade,
  company_id      uuid not null references public.companies(id) on delete cascade,
  description     text,
  total_area_sqft numeric,
  year_built      int,
  amenities       text[],
  updated_at      timestamptz not null default now()
);

create table public.office_floors (              -- Floor
  floor_id           uuid primary key references public.floors(id) on delete cascade,
  project_id         uuid not null references public.projects(id) on delete cascade,
  company_id         uuid not null references public.companies(id) on delete cascade,
  description        text,
  lettable_area_sqft numeric,
  updated_at         timestamptz not null default now()
);

create table public.office_units (               -- Unit
  unit_id           uuid primary key references public.units(id) on delete cascade,
  project_id        uuid not null references public.projects(id) on delete cascade,
  company_id        uuid not null references public.companies(id) on delete cascade,
  office_status     public.office_status not null default 'available',
  status_changed_at timestamptz not null default now(),
  available_from    date,
  unit_type         public.office_unit_type not null default 'suite',
  seat_capacity     int check (seat_capacity >= 0),
  cabins            int,
  meeting_rooms     int,
  fit_out           public.office_fit_out,
  asking_rent       numeric,
  asking_rent_basis public.office_rent_basis,
  asking_deposit    numeric,
  updated_at        timestamptz not null default now()
);

-- ── Staff-only tables (editors and above; never public) ───────────────────────
create table public.office_leases (
  id                 uuid primary key default gen_random_uuid(),
  unit_id            uuid not null references public.units(id),   -- no cascade: decision 25
  project_id         uuid not null references public.projects(id) on delete cascade,
  company_id         uuid not null references public.companies(id) on delete cascade,
  client_name        text not null,
  contact_name       text,
  contact_phone      text,
  contact_email      text,
  seats              int check (seats >= 0),
  start_date         date,
  end_date           date,
  lock_in_until      date,
  notice_period_days int,
  notice_given_on    date,
  rent_amount        numeric,
  rent_basis         public.office_rent_basis,
  deposit_amount     numeric,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.office_lease_documents (
  id           uuid primary key default gen_random_uuid(),
  lease_id     uuid not null references public.office_leases(id) on delete cascade,
  project_id   uuid not null references public.projects(id) on delete cascade,
  company_id   uuid not null references public.companies(id) on delete cascade,
  display_name text not null,
  file_path    text not null,
  created_at   timestamptz not null default now()
);

create index office_units_project_status_idx on public.office_units (project_id, office_status);
create index office_blocks_project_idx       on public.office_blocks (project_id);
create index office_buildings_project_idx    on public.office_buildings (project_id);
create index office_floors_project_idx       on public.office_floors (project_id);
create index office_leases_unit_idx          on public.office_leases (unit_id);
create index office_leases_project_idx       on public.office_leases (project_id);
create index office_lease_documents_lease_idx   on public.office_lease_documents (lease_id);
create index office_lease_documents_project_idx on public.office_lease_documents (project_id);

comment on table public.office_units is
  'Office data for a unit. PUBLIC once the project is published, so it holds no occupancy or client data (decision 12).';
comment on table public.office_leases is
  'STAFF-ONLY (can_write_project). Never add an anon policy. unit_id has no cascade: a unit with leases cannot be deleted (decision 25).';
comment on table public.office_lease_documents is
  'STAFF-ONLY lease paperwork. Never add an anon policy; served only through a staff route.';

-- ── Trigger functions ──────────────────────────────────────────────────────────

-- Copies project_id / company_id from the parent row, so a client can never
-- attach a row to another company by sending its own ids. Runs with the
-- CALLER's rights: a parent hidden by RLS counts as missing and is refused.
create or replace function private.office_inherit_ownership()
returns trigger
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_project uuid;
  v_company uuid;
begin
  case tg_table_name
    when 'office_projects' then
      select p.id, p.company_id into v_project, v_company from projects p where p.id = new.project_id;
    when 'office_blocks' then
      select b.project_id, b.company_id into v_project, v_company from blocks b where b.id = new.block_id;
    when 'office_buildings' then
      select b.project_id, b.company_id into v_project, v_company from buildings b where b.id = new.building_id;
    when 'office_floors' then
      select f.project_id, f.company_id into v_project, v_company from floors f where f.id = new.floor_id;
    when 'office_units', 'office_leases' then
      select u.project_id, u.company_id into v_project, v_company from units u where u.id = new.unit_id;
    when 'office_lease_documents' then
      select l.project_id, l.company_id into v_project, v_company from office_leases l where l.id = new.lease_id;
    else
      raise exception 'office_inherit_ownership: unexpected table %', tg_table_name;
  end case;

  if v_company is null then
    raise exception 'The parent of this % row does not exist or is not visible to you.', tg_table_name
      using errcode = '42501';
  end if;

  new.project_id := v_project;
  new.company_id := v_company;
  return new;
end $function$;

create or replace function private.office_units_before_write()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.office_status is distinct from old.office_status then
    new.status_changed_at := now();
  end if;
  new.updated_at := now();
  return new;
end $function$;

-- Same shape as private.units_guard_viewer: below editor rank, only the status
-- (and the columns that move with it) may change. Compares VALUES, so a form
-- that resends unchanged fields alongside a status change is allowed.
create or replace function private.office_units_guard_viewer()
returns trigger
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;
  if private.can_write_project(new.project_id) then
    return new;
  end if;
  if (to_jsonb(new) - 'office_status' - 'status_changed_at' - 'updated_at')
     is distinct from
     (to_jsonb(old) - 'office_status' - 'status_changed_at' - 'updated_at') then
    raise exception 'viewer role may only change office status'
      using errcode = '42501';
  end if;
  return new;
end $function$;

-- Keeps the old units.status honest for screens that only read that column.
-- One-way; residential units have no office_units row, so it never runs for them.
create or replace function private.office_units_sync_unit_status()
returns trigger
language plpgsql
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_status public.unit_status;
begin
  v_status := case new.office_status
    when 'available' then 'available'
    when 'reserved'  then 'negotiation'
    when 'occupied'  then 'booked'
    when 'notice'    then 'booked'
    else 'blocked'
  end;
  update units set status = v_status
   where id = new.unit_id and status is distinct from v_status;
  return null;
end $function$;

-- Refuses a CURRENT lease that would push the unit's current seats above its
-- capacity. Only when both the seat count and the capacity are known. A lease
-- with no start date counts as current (conservative).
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

-- ── Triggers (BEFORE triggers fire in name order: ownership, then the rest) ────
create trigger office_projects_a_ownership  before insert or update on public.office_projects  for each row execute function private.office_inherit_ownership();
create trigger office_projects_b_touch      before update           on public.office_projects  for each row execute function private.touch_updated_at();
create trigger office_blocks_a_ownership    before insert or update on public.office_blocks    for each row execute function private.office_inherit_ownership();
create trigger office_blocks_b_touch        before update           on public.office_blocks    for each row execute function private.touch_updated_at();
create trigger office_buildings_a_ownership before insert or update on public.office_buildings for each row execute function private.office_inherit_ownership();
create trigger office_buildings_b_touch     before update           on public.office_buildings for each row execute function private.touch_updated_at();
create trigger office_floors_a_ownership    before insert or update on public.office_floors    for each row execute function private.office_inherit_ownership();
create trigger office_floors_b_touch        before update           on public.office_floors    for each row execute function private.touch_updated_at();

create trigger office_units_a_ownership     before insert or update on public.office_units for each row execute function private.office_inherit_ownership();
create trigger office_units_b_before_write  before update           on public.office_units for each row execute function private.office_units_before_write();
create trigger office_units_c_guard_viewer  before update           on public.office_units for each row execute function private.office_units_guard_viewer();
create trigger office_units_sync_unit_status after insert or update of office_status on public.office_units
  for each row execute function private.office_units_sync_unit_status();

create trigger office_leases_a_ownership    before insert or update on public.office_leases for each row execute function private.office_inherit_ownership();
create trigger office_leases_b_check_seats  before insert or update on public.office_leases for each row execute function private.office_leases_check_seats();
create trigger office_leases_c_touch        before update           on public.office_leases for each row execute function private.touch_updated_at();
create trigger office_lease_documents_a_ownership before insert or update on public.office_lease_documents
  for each row execute function private.office_inherit_ownership();

-- ── Privileges (explicit; never rely on default privileges) ────────────────────
revoke all on public.office_projects, public.office_blocks, public.office_buildings, public.office_floors,
              public.office_units, public.office_leases, public.office_lease_documents
  from public, anon, authenticated;
grant select on public.office_projects, public.office_blocks, public.office_buildings, public.office_floors,
                public.office_units
  to anon;
grant select, insert, update, delete on public.office_projects, public.office_blocks, public.office_buildings,
                public.office_floors, public.office_units, public.office_leases, public.office_lease_documents
  to authenticated;
grant all on public.office_projects, public.office_blocks, public.office_buildings, public.office_floors,
             public.office_units, public.office_leases, public.office_lease_documents
  to service_role;

-- ── Row-level security ─────────────────────────────────────────────────────────
alter table public.office_projects        enable row level security;
alter table public.office_blocks          enable row level security;
alter table public.office_buildings       enable row level security;
alter table public.office_floors          enable row level security;
alter table public.office_units           enable row level security;
alter table public.office_leases          enable row level security;
alter table public.office_lease_documents enable row level security;

-- Compound, building, tower, floor: public once published; editors write.
create policy office_projects_anon_read   on public.office_projects  for select to anon          using (public.project_is_public(project_id));
create policy office_projects_member_read on public.office_projects  for select to authenticated using (private.can_read_project(project_id));
create policy office_projects_editor_all  on public.office_projects  for all    to authenticated using (private.can_write_project(project_id)) with check (private.can_write_project(project_id));

create policy office_blocks_anon_read     on public.office_blocks    for select to anon          using (public.project_is_public(project_id));
create policy office_blocks_member_read   on public.office_blocks    for select to authenticated using (private.can_read_project(project_id));
create policy office_blocks_editor_all    on public.office_blocks    for all    to authenticated using (private.can_write_project(project_id)) with check (private.can_write_project(project_id));

create policy office_buildings_anon_read   on public.office_buildings for select to anon          using (public.project_is_public(project_id));
create policy office_buildings_member_read on public.office_buildings for select to authenticated using (private.can_read_project(project_id));
create policy office_buildings_editor_all  on public.office_buildings for all    to authenticated using (private.can_write_project(project_id)) with check (private.can_write_project(project_id));

create policy office_floors_anon_read     on public.office_floors    for select to anon          using (public.project_is_public(project_id));
create policy office_floors_member_read   on public.office_floors    for select to authenticated using (private.can_read_project(project_id));
create policy office_floors_editor_all    on public.office_floors    for all    to authenticated using (private.can_write_project(project_id)) with check (private.can_write_project(project_id));

-- Unit: viewers may update (the guard limits them to office_status).
create policy office_units_anon_read      on public.office_units for select to anon          using (public.project_is_public(project_id));
create policy office_units_member_read    on public.office_units for select to authenticated using (private.can_read_project(project_id));
create policy office_units_viewer_update  on public.office_units for update to authenticated
  using (private.can_set_status(project_id)) with check (private.can_set_status(project_id));
create policy office_units_editor_insert  on public.office_units for insert to authenticated with check (private.can_write_project(project_id));
create policy office_units_editor_delete  on public.office_units for delete to authenticated using (private.can_write_project(project_id));

-- Leases and their paperwork: editors and above only; no anon policy, ever.
create policy office_leases_editor_all on public.office_leases for all to authenticated
  using (private.can_write_project(project_id)) with check (private.can_write_project(project_id));
create policy office_lease_documents_editor_all on public.office_lease_documents for all to authenticated
  using (private.can_write_project(project_id)) with check (private.can_write_project(project_id));
