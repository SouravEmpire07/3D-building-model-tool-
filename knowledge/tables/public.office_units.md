---
id: tables/public.office_units
type: table
title: office_units
summary: Office data for a unit: office status, type, seats, fit-out and asking terms. Public once the project is published, so it holds no occupancy or client data.
files: [supabase/migrations/20261123111232_office_tables.sql, web/types/office.ts]
tables: [public.office_units]
depends_on: [modules/db-functions, modules/office, tables/public.units]
used_by: [modules/office]
updated: 2026-11-23
---

# office_units

## Purpose
Side table of `units` for office projects. The office status lives here, separate from residential status (decision 5); the old `units.status` is kept in step by a trigger.

## Notable columns
- `office_status` (`available, reserved, occupied, notice, blocked`), `status_changed_at`.
- `unit_type` (`whole_floor, part_floor, suite, open_seating`), `seat_capacity` (>= 0), `cabins`, `meeting_rooms`, `fit_out`.
- `asking_rent` (null = not shown), `asking_rent_basis` (`per_seat_month, per_sqft_month`), `asking_deposit`, `available_from`.
- No seats-occupied column on purpose: occupancy is derived from current leases and is staff-only (decision 12).

## Relationships
- `unit_id` PK → units CASCADE; `project_id` → projects CASCADE; `company_id` → companies CASCADE. Index `(project_id, office_status)`.

## Access
- anon: SELECT when `project_is_public(project_id)`.
- authenticated: SELECT with `can_read_project`; UPDATE with `can_set_status` (viewers too — the guard trigger limits them); INSERT/DELETE with `can_write_project`.
- Grants: anon SELECT only; authenticated SELECT/INSERT/UPDATE/DELETE; service_role ALL.

## Triggers
- `office_units_a_ownership` (BEFORE INSERT/UPDATE) → `private.office_inherit_ownership`: copies `project_id`/`company_id` from the parent; a parent hidden by RLS is refused (42501).
- `office_units_b_before_write` (BEFORE UPDATE) → stamps `status_changed_at` on status change, `updated_at` always.
- `office_units_c_guard_viewer` (BEFORE UPDATE) → below editor rank only `office_status` may change (values compared, so unchanged fields may be resent); skipped when fired by another trigger.
- `office_units_sync_unit_status` (AFTER INSERT/UPDATE OF office_status) → sets `units.status`: available→available, reserved→negotiation, occupied→booked, notice→booked, blocked→blocked.

## Written by / read by
- Nothing writes it yet (Phase 4 unit editor). Not in the realtime publication (owner decision pending).
