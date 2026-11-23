---
id: tables/public.buildings
type: table
title: buildings
summary: Optional tower / villa / clubhouse / amenity inside a project; its footprint and floor height drive the generated 3D massing.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.buildings]
depends_on: [modules/db-functions, tables/public.projects, tables/public.blocks, tables/public.phases]
used_by: [modules/admin-structure, modules/admin-inventory, modules/admin-mapping, modules/public-site, modules/site-plan-viewer, modules/project-map, modules/lib-supabase, flows/structure-editing]
updated: 2026-11-23
---

# buildings

## Purpose
Middle level of the tree. Row type `Building`; the public bundle loads it as
`BuildingWithFloors` (`buildings.select('*,floors(*)')` in `lib/queries.ts` `getProjectBundle`).

## Notable columns
- `kind` (enum `building_kind`: tower, villa, clubhouse, amenity).
- `footprint` — polygon in SITE-PLAN pixels. With `floor_height_m` (> 0, default 3.2) and the
  floor count it is the whole input to the generated massing on the map.
- `is_sellable` — nothing edits it directly; `BuildingPanel.tsx` derives it from kind
  (tower/villa = true).
- `possession_date` — handover month stored as the 1st (DB comment).
- `name` — substituted for `{building}` in unit identifiers; renaming does not recompose them.

## Relationships
- `project_id` → projects CASCADE; `company_id` → companies CASCADE.
- `block_id` → blocks SET NULL; `phase_id` → phases SET NULL.
- `floors.building_id` → CASCADE and `units.building_id` → **CASCADE**: deleting a building
  deletes its floors and units.

## Access
- anon: SELECT when `public.project_is_public(project_id)`.
- authenticated: SELECT `can_read_project`; ALL `can_write_project`.

## Triggers
- `buildings_company` (BEFORE INSERT/UPDATE) → `private.inherit_company_from_project`.
- `buildings_touch` → `updated_at`.

## Written by / read by
- Write: `components/admin/structure/AddBuilding.tsx` (insert), `structure/BuildingPanel.tsx`
  (update/delete, and copies a phase change onto its units) — admin-structure.
- Read: `lib/queries.ts` (lib-supabase → site-plan-viewer, project-map, admin-mapping),
  `app/(public)/[company]/[project]/[identifier]/page.tsx` (public-site),
  inventory page (admin-inventory).
