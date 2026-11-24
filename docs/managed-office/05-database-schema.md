# 5. Database schema

**Status: Migrations 1 and 2 applied to live in Phase 1 (23 Nov 2026)** as `supabase/migrations/20261123110808_office_enum_labels.sql`, `20261123111232_office_tables.sql` and the review fixes `20261123112820_office_review_fixes.sql`; those files are the exact SQL. `office_create_unit` and the realtime publication are not yet applied (Phase 4 / owner decision).

## How existing data stays safe

- **No existing table, column or function is altered** by Migrations 1 and 2.
- Office data lives in side tables linked one-to-one to existing rows. A residential row simply has no matching office row.
- Triggers added here sit on the new tables, so they cannot fire for residential data.
- The only change to an existing table comes later (Phase 6): a guard on `units` that acts only when the unit has an office row.

## Level mapping

| Level | Existing table | New side table |
|---|---|---|
| Compound | `projects` | `office_projects` |
| Building | `blocks` | `office_blocks` |
| Tower | `buildings` | `office_buildings` |
| Floor | `floors` | `office_floors` |
| Unit | `units`, `unit_shapes` | `office_units`, `office_leases` |

## Public-safe versus staff-only

Row-level security hides whole rows, not individual columns. So each table is one or the other, never mixed.

| Table | Visibility |
|---|---|
| `office_projects`, `office_blocks`, `office_buildings`, `office_floors`, `office_units` | Public once the project is published |
| `office_leases`, `office_lease_documents` | Staff only; no public policy, ever |

## Migration 1 — enum labels (its own file)

A new enum value cannot be used in the same transaction that adds it, so this runs separately.

```sql
alter type public.project_kind add value if not exists 'managed_office';
alter type public.floor_kind   add value if not exists 'office';
```

## Migration 2 — types and tables

```sql
create type public.office_status     as enum ('available','reserved','occupied','notice','blocked');
create type public.office_unit_type  as enum ('whole_floor','part_floor','suite','open_seating');
create type public.office_rent_basis as enum ('per_seat_month','per_sqft_month');
create type public.office_fit_out    as enum ('bare_shell','warm_shell','fitted','managed');

-- ── Public-safe ─────────────────────────────────────────────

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
  -- no seats_occupied here: this table is public-readable (decision 12).
  -- Occupancy is derived from current leases, staff-only — see below.
  cabins            int,
  meeting_rooms     int,
  fit_out           public.office_fit_out,
  asking_rent       numeric,                     -- null = not shown
  asking_rent_basis public.office_rent_basis,
  asking_deposit    numeric,
  updated_at        timestamptz not null default now()
);
create index office_units_project_status_idx
  on public.office_units (project_id, office_status);

-- ── Staff-only ──────────────────────────────────────────────

create table public.office_leases (
  id                 uuid primary key default gen_random_uuid(),
  unit_id            uuid not null references public.units(id),   -- no cascade, see below
  project_id         uuid not null references public.projects(id) on delete cascade,
  company_id         uuid not null references public.companies(id) on delete cascade,
  client_name        text not null,
  contact_name       text,
  contact_phone      text,
  contact_email      text,
  seats              int,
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
```

### Notes on the design

- **Leases are many per unit.** This keeps lease history and lets several clients share one open seating area.
- **Seats occupied is derived, never typed.** It is the sum of `seats` over the unit's current leases (`start_date <= today` and no `end_date`, or `end_date >= today`). That keeps it staff-only (it lives with the leases) and stops a typed count drifting from the actual leases. A BEFORE INSERT/UPDATE trigger on `office_leases` refuses a lease that would push current seats above `office_units.seat_capacity`.
- **`office_leases.unit_id` has no cascade.** Deleting a unit, floor or tower that still has leases is refused, protecting lease history. Deleting the whole project still works, because leases cascade through `project_id`.
- **The fields on building, tower and floor tables are placeholders** until the real list is supplied.
- **Individual desks later:** a child table `office_desks(unit_id, label, x, y, status)` needs no change to anything above.

## As built (Phase 1)

- Trigger functions (schema `private`, SECURITY INVOKER): `office_inherit_ownership` (all seven tables), `office_units_before_write`, `office_units_guard_viewer`, `office_units_sync_unit_status`, `office_leases_check_seats`; `touch_updated_at` reused for `updated_at`. BEFORE triggers are named `<table>_a_ownership`, `_b_…`, `_c_…` so ownership always runs first.
- A lease with **no start date counts as current** for the seat check (conservative); the check only runs when both the lease's seats and the unit's capacity are known.
- `seats >= 0` CHECK added on `office_leases`. Explicit grants: anon gets SELECT on the five public-safe tables only and nothing on lease tables.
- Creating an office project is one database call, `public.office_create_project(...)` (SECURITY INVOKER), which writes `projects` and `office_projects` in one transaction.
- The seat check never refuses an UPDATE that keeps the same unit, does not raise seats and was already current, so leases on an over-booked unit (capacity lowered, a future lease starting) stay editable.
- Extra indexes on `project_id` of each side table, `office_leases(unit_id)` and `office_lease_documents(lease_id)`.

## As built (Phase 3)

- New columns: `office_floors.floor_height_m` (null = the tower's height) and `office_projects.site_scale_calibrated`.
- `floors.outline` holds a floor's own outline (site pixels); null = the tower footprint.
- Editor functions (SECURITY INVOKER, explicit `can_write_project` check → 42501, refusals `OFFICE:<code>`): office_set_grid, office_set_scale, office_replace_site_image, office_import_site_image, office_move_all, office_create_tower, office_update_tower, office_set_floor_count, office_delete_tower, office_apply_floor_range, office_set_floor_plan. Helpers in `private`: `office_poly_map`, `office_require_write`, `office_refit_plan` (blank plan = 10 px per metre of the floor's outline; unit shapes rescaled), `office_floor_label`, `office_check_outline`, `office_add_floors`.
- Removing floors or a tower with units is refused (`OFFICE:has_units`).

## As built (Phase 4)

- `office_buildings.code` (unique per project) and `office_units.area_is_typed`; office projects use identifier pattern `{number}` and store `CODE-FFNN` in `units.number`.
- Functions: `office_create_units`, `office_update_unit_shape`, `office_rename_unit`, `office_delete_unit` (refused with leases), `office_set_tower_code`; helpers `private.office_unit_name`, `office_poly_area`, `office_recompute_area` (`office_refit_plan` now always recomputes drawn areas).
- Private bucket `lease-documents` with policies `lease_docs_select/insert/delete` (editors of the project in the path only, via `private.lease_doc_project`).

## Ownership columns

Every new table carries `project_id` and `company_id`. A BEFORE INSERT/UPDATE trigger copies both from the parent row and raises an error if the parent is not visible to the caller. This follows the existing `private.inherit_company_from_project()` and `inherit_company_from_unit()` pattern, and stops a client attaching a row to another company's unit by sending its own ids.

## Access rules

Modelled on the existing `units` policies and helper functions.

```sql
alter table public.office_units enable row level security;

create policy office_units_anon_read on public.office_units
  for select to anon using (public.project_is_public(project_id));

create policy office_units_member_read on public.office_units
  for select to authenticated using (private.can_read_project(project_id));

create policy office_units_viewer_update on public.office_units
  for update to authenticated
  using (private.can_set_status(project_id))
  with check (private.can_set_status(project_id));

create policy office_units_editor_insert on public.office_units
  for insert to authenticated with check (private.can_write_project(project_id));

create policy office_units_editor_delete on public.office_units
  for delete to authenticated using (private.can_write_project(project_id));
```

| Table | Public read | Staff read | Write |
|---|---|---|---|
| `office_units` | Published projects | `can_read_project` | Editors all fields; viewers `office_status` only |
| `office_projects`, `office_blocks`, `office_buildings`, `office_floors` | Published projects | `can_read_project` | `can_write_project` |
| `office_leases`, `office_lease_documents` | **Never** | `can_write_project` (editors and above; decision 13) | `can_write_project` |

Lease reads use `can_write_project`, not `can_read_project`: a viewer-rank member must not see clients, rents or lease documents. The staff lease-document route checks the same rank.

A guard trigger, `private.office_units_guard_viewer()`, copies the shape of the existing `units_guard_viewer`: for a caller below editor rank, any change other than `office_status` is refused.

## Keeping `units.status` honest

Existing screens (company landing, project landing, project list, inventory counts) read the old `units.status`. Left at its default, they would report every office unit as available. An AFTER INSERT OR UPDATE OF `office_status` trigger on `office_units` sets it:

| `office_status` | `units.status` |
|---|---|
| available | available |
| reserved | negotiation |
| occupied | booked |
| notice | booked |
| blocked | blocked |

It is one-way. Residential units have no `office_units` row, so it never runs for them.

**Phase 6 addition:** a BEFORE UPDATE OF `status` trigger on `units` that refuses a change disagreeing with the unit's office status. It does nothing for units without an office row.

## Scale and blank grids

- One number, `office_projects.site_m_per_px`, converts drawn pixels to metres.
- **Blank-grid compound:** no site image, with `site_plan_width/height` set (for example 3000 × 2000 at 0.1 m/px is 300 × 200 m).
- **Traced compound:** the image's own pixel size, with scale from a typed site width in metres.
- **Blank-grid floor:** no plan image, with plan size set to the tower outline's bounding box.
- Replacing a site image must rescale tower outlines and the scale together.

## Creating a unit in one step

A function `public.office_create_unit(...)`, running with the caller's rights, inserts the `units`, `office_units` and `unit_shapes` rows in one transaction. `units.area_sqft` is required and must be positive, so it is computed from the drawn shape and the scale.

## Live updates

```sql
alter publication supabase_realtime add table public.office_units;
```

Phase 0 found the publication is **empty** on the live database (`units` is not in it either), so live updates are an owner decision, asked in the phase that adds them. Lease tables are never published.

## Project limits

No database change. A company's allowance for the new kind is simply absent until staff set it; the work is in the ten code places listed in [04-base-code-changes.md](04-base-code-changes.md).

## Rollback

1. Remove `office_units` from the realtime publication.
2. Drop the new triggers and functions.
3. Drop the tables, leases first.
4. Drop the four new enum types.

The two labels added in Migration 1 cannot be removed from their enums, but do nothing once no row uses them, so delete or convert office projects first.

## Phase 0 checklist

Read from the live database before applying anything:

All read from the live database on 23 Nov 2026; the full schema is now `supabase/migrations/20261123000000_baseline.sql`.

- [x] Column definitions of `projects`, `blocks`, `phases`, `buildings`, `floors`, `units`, `unit_shapes` — in the baseline. `units.area_sqft` is NOT NULL; `buildings` and `units` both carry `phase_id`; `buildings.possession_date` exists.
- [x] Function bodies: `enforce_project_limit` (fires on publish only; in `per_type` mode a kind missing from `max_projects_by_kind` has limit 0 — so no DB change is needed, as planned), `units_guard_viewer` (allow-list: a viewer may change only `status`, `status_changed_at`, `status_changed_by`, `updated_at`; **skipped when `pg_trigger_depth() > 1`**), `units_before_write` (sets `company_id`, composes `identifier`, stamps `status_changed_at`).
- [x] All triggers on `units`: `units_before_write`, `units_guard_viewer`, `units_after_write` (refreshes `total_price`).
- [x] `public.project_is_public(p_project uuid)`, `private.can_read_project(p_project uuid)`, `can_write_project(p_project uuid)`, `can_set_status(p_project uuid)` — all boolean. Rank: 4 staff/owner, 3 admin, 2 editor, 1 viewer. `can_read_project` = `can_set_status` = rank ≥ 1; `can_write_project` = rank ≥ 2.
- [x] Tables in `supabase_realtime`: **none**.
- [x] Enums unchanged from the repo: `project_kind` = `plotted, apartment, villa, mixed`; `floor_kind` = `residential, amenity, parking, refuge`.
- [x] `phases` exists: `id, project_id, company_id, name, display_order, created_at, updated_at` (created by live-only migration `phases_and_floor_grouping`).
- [x] `units` is **not** in `supabase_realtime`, so `SitePlanViewer`'s subscription receives nothing today (knowledge/decisions/known-issues.md). Consequence for this plan: publishing `office_units` (and whether to add `units`) is an owner decision, to be asked at the phase that adds live updates.

Effect on the design: the `office_status` → `units.status` sync trigger will not be blocked by `units_guard_viewer` for viewers, because that update comes from a trigger (depth 2).
