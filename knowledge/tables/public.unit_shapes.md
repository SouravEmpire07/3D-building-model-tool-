---
id: tables/public.unit_shapes
type: table
title: unit_shapes
summary: A unit's polygon on one surface — the project site plan (floor_id null) or a floor plan — in top-left-origin image pixels.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.unit_shapes]
depends_on: [modules/db-functions, tables/public.units, tables/public.floors]
used_by: [modules/admin-mapping, modules/admin-structure, modules/admin-projects, modules/public-site, modules/site-plan-viewer, modules/project-map, modules/lib-supabase, flows/polygon-mapping]
updated: 2026-11-23
---

# unit_shapes

## Purpose
A polygon belongs to the (unit, SURFACE) pair, not to the unit. `floor_id` null = drawn on the
project site plan (plots); set = drawn on that floor's plan. Two shapes for one unit = a duplex.
Row type `UnitShape`.

## Notable columns
- `polygon` (jsonb, not null) — `[[x, y], ...]` in image pixels, origin TOP-LEFT, y DOWN (the SVG
  convention; v1 stored y as Leaflet lat). Only `web/lib/leaflet-coords.ts` flips it.
- `is_primary` — partial unique index `unit_shapes_one_primary_idx`: at most one primary per unit.
- Unique `(unit_id, floor_id)`: one shape per unit per floor. Because NULLs are distinct in a
  Postgres unique constraint, it does NOT stop two site-plan (`floor_id` null) shapes for a unit.
- No `project_id` column.

## Relationships
- `unit_id` → units CASCADE; `floor_id` → floors CASCADE; `company_id` → companies CASCADE.

## Access
- anon: SELECT when the parent unit's project passes `public.project_is_public`.
- authenticated: SELECT if `can_read_project` on the unit's project; ALL if `can_write_project`.

## Triggers
- `unit_shapes_company` (BEFORE INSERT/UPDATE) → `private.inherit_company_from_unit`.
- `unit_shapes_touch` → `updated_at`.

## Gotchas
- `lib/queries.ts:97` `getProjectBundle` loads shapes by `company_id` (limit 10000) and filters to
  the project's units in JS, because there is no project_id. `unit_shapes.company_id` has **no
  index**, so this scans the table.
- Replacing a plan image at a new size must rescale shapes (`FloorList.tsx` `setPlanDims`;
  `ProjectFields.tsx` does the same for site-plan shapes) or every unit silently moves.

## Written by / read by
- Write: `components/admin/polygon/PolygonEditor.tsx` (insert/update/delete) — admin-mapping;
  `components/admin/structure/FloorList.tsx` (rescale) — admin-structure;
  `components/admin/project/ProjectFields.tsx` (rescale on site-plan size change) — admin-projects.
- Read: `lib/queries.ts` (lib-supabase → site-plan-viewer, project-map, admin-mapping),
  `app/(public)/[company]/[project]/[identifier]/page.tsx` (public-site).
