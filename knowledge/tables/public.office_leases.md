---
id: tables/public.office_leases
type: table
title: office_leases
summary: "STAFF-ONLY lease records: client, contacts, seats, dates, notice, rent and deposit. Many per unit; editors and above only."
files: [supabase/migrations/20261123111232_office_tables.sql, supabase/migrations/20261201120000_office_review_fixes_2.sql, web/types/office.ts]
tables: [public.office_leases]
depends_on: [modules/db-functions, modules/office, tables/public.units]
used_by: [modules/office]
updated: 2026-12-01
---

# office_leases

## Purpose
Lease history per unit (several clients may share open seating). Never readable by the public or by viewers (decision 13).

## Notable columns
- `client_name` (required); contacts; `seats`; `start_date`, `end_date`, `lock_in_until`, `notice_period_days`, `notice_given_on`; `rent_amount`, `rent_basis`, `deposit_amount`; `notes`.
- A lease is CURRENT when `(start_date is null or <= today) and (end_date is null or >= today)`.

## Relationships
- `unit_id` → units with NO cascade: deleting a unit (or its floor/tower) that has leases is refused (decision 25). `project_id` → projects CASCADE, so deleting the whole project still removes leases. `company_id` → companies CASCADE.

## Access
- anon: no grant and no policy, ever.
- authenticated: ALL with `private.can_write_project` (editors and above).

## Triggers
- `office_leases_a_ownership` (BEFORE INSERT/UPDATE) → `private.office_inherit_ownership`: copies `project_id`/`company_id` from the parent; a parent hidden by RLS is refused (42501).
- "Current" means against `private.office_today()` — the calendar day in Asia/Kolkata, not UTC's `current_date`
  (1 Dec 2026; between 00:00 and 05:30 IST a lease starting today used to escape the check). The seat check takes the
  per-unit advisory lock BEFORE reading the capacity, and `office_units_d_check_capacity` takes the same lock, so a
  new lease and a capacity cut saved at the same moment cannot both pass.
- `office_leases_b_check_seats` (BEFORE INSERT/UPDATE) → refuses a current lease that would push current seats above `office_units.seat_capacity` (23514); only when both numbers are known; serialised per unit with an advisory lock. An UPDATE that keeps the unit, does not raise seats and was already current is never refused (so notes or a notice can be recorded on an over-booked unit).
- `office_leases_c_touch` (BEFORE UPDATE) → `updated_at`.

## Written by / read by
- Write: `office-leases.repository.ts` (save / end = set end date / delete) from the editor's lease panel, editors
  only. The seat trigger's sentence ("This lease needs N seat(s)…") reaches the user unchanged.
- Read: `listLeases` → seats occupied and `statusAdvice` (editor, 3D staff card); never for viewers or the public.
- `office_delete_unit` refuses a unit that has leases (decision 25).
