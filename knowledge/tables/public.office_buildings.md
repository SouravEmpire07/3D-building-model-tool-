---
id: tables/public.office_buildings
type: table
title: office_buildings
summary: Tower-level office details (side table of buildings). Placeholder fields until the owner supplies the real list.
files: [supabase/migrations/20261123111232_office_tables.sql, supabase/migrations/20261124140000_office_units.sql, web/types/office.ts]
tables: [public.office_buildings]
depends_on: [modules/db-functions, modules/office, tables/public.buildings]
used_by: [modules/office]
updated: 2026-11-24
---

# office_buildings

## Purpose
One optional row per `buildings` row of an office project. "Tower" in office language.

## Notable columns
- `code` (Phase 4) — 1–8 letters/digits, unique per project (case-insensitive); unit names are `CODE-FFNN`.
  Changing it (`office_set_tower_code`) renames the tower's units. Manyata codes were backfilled from its unit names.
- `description`, `total_area_sqft`, `year_built`, `amenities` — placeholders (decision 26).

## Relationships
- `building_id` PK → buildings CASCADE; `project_id` → projects CASCADE; `company_id` → companies CASCADE.

## Access
- anon: SELECT when `public.project_is_public(project_id)` (published project of an active company).
- authenticated: SELECT with `private.can_read_project`; INSERT/UPDATE/DELETE with `private.can_write_project`.
- Grants: anon SELECT only; authenticated SELECT/INSERT/UPDATE/DELETE; service_role ALL.

## Triggers
- `office_buildings_a_ownership` (BEFORE INSERT/UPDATE) → `private.office_inherit_ownership`: copies `project_id`/`company_id` from the parent; a parent hidden by RLS is refused (42501).
- `office_buildings_b_touch` (BEFORE UPDATE) → `private.touch_updated_at`.

## Written by / read by
- Write: `office_create_tower` (row), `office_set_tower_code`, `saveTowerDetails` (placeholders).
- Read: `office-model.repository.ts` (codes for unit naming, details).
