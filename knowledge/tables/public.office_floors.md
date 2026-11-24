---
id: tables/public.office_floors
type: table
title: office_floors
summary: Floor-level office details (side table of floors). Placeholder fields until the owner supplies the real list.
files: [supabase/migrations/20261123111232_office_tables.sql, supabase/migrations/20261124120000_office_editor_site.sql, web/types/office.ts]
tables: [public.office_floors]
depends_on: [modules/db-functions, modules/office, tables/public.floors]
used_by: [modules/office]
updated: 2026-11-24
---

# office_floors

## Purpose
One optional row per `floors` row of an office project. Office floors use `floor_kind = office`.

## Notable columns
- `floor_height_m` (numeric, > 0, null = the tower's `buildings.floor_height_m`) — per-floor height (Phase 3).
- `description`, `lettable_area_sqft` — placeholders (decision 26).

## Relationships
- `floor_id` PK → floors CASCADE; `project_id` → projects CASCADE; `company_id` → companies CASCADE.

## Access
- anon: SELECT when `public.project_is_public(project_id)` (published project of an active company).
- authenticated: SELECT with `private.can_read_project`; INSERT/UPDATE/DELETE with `private.can_write_project`.
- Grants: anon SELECT only; authenticated SELECT/INSERT/UPDATE/DELETE; service_role ALL.

## Triggers
- `office_floors_a_ownership` (BEFORE INSERT/UPDATE) → `private.office_inherit_ownership`: copies `project_id`/`company_id` from the parent; a parent hidden by RLS is refused (42501).
- `office_floors_b_touch` (BEFORE UPDATE) → `private.touch_updated_at`.

## Written by / read by
- Write: `office_create_tower` / `office_set_floor_count` (one row per new floor), `office_apply_floor_range`
  (height), `saveFloorDetails` in `office-editor.repository.ts` (placeholders).
- Read: `office-model.repository.ts` → `buildScene` (heights) and the editor.
