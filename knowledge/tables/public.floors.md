---
id: tables/public.floors
type: table
title: floors
summary: A level of a building, with its own plan image whose pixel size is the coordinate space of the unit shapes drawn on it.
files: [supabase/migrations/20261123000000_baseline.sql, supabase/migrations/20261123110808_office_enum_labels.sql, web/types/db.ts]
tables: [public.floors]
depends_on: [modules/db-functions, tables/public.buildings, tables/public.projects]
used_by: [modules/admin-structure, modules/admin-mapping, modules/admin-inventory, modules/public-site, modules/site-plan-viewer, modules/project-map, modules/lib-supabase, flows/structure-editing, flows/polygon-mapping]
updated: 2026-11-23
---

# floors

## Purpose
A level inside a building. Row type `Floor`. Level 0 is ground, negative levels are basements;
`kind` says what the floor is FOR (residential, amenity, parking, refuge, and `office` since Phase 1).

## Notable columns
- `level` — unique per building (`floors_building_id_level_key`); also drives floor rise in
  `public.unit_effective_rate` (`greatest(0, level - floor_rise_from_level) * floor_rise_per_sqft`).
- `label` — substituted for `{floor}` in unit identifiers; relabelling does not recompose them.
- `plan_image_url`, `plan_width`, `plan_height` — natural pixel size of the plan = coordinate
  space of `unit_shapes` with this `floor_id`. Changing the size rescales existing shapes in app
  code (`setPlanDims` in `components/admin/structure/FloorList.tsx`), not in the database.
- `outline` — optional polygon in SITE pixels. Managed office: this floor's own outline (null = the tower footprint);
  the residential map only reads it when a building has no footprint.

## Relationships
- `building_id` → buildings CASCADE; `project_id` → projects CASCADE; `company_id` → companies CASCADE.
- `units.floor_id` → **CASCADE** and `unit_shapes.floor_id` → CASCADE: deleting a floor deletes
  its units and shapes.

## Access
- anon: SELECT when `public.project_is_public(project_id)`.
- authenticated: SELECT `can_read_project`; ALL `can_write_project`.

## Triggers
- `floors_company` (BEFORE INSERT/UPDATE) → `private.inherit_company_from_project`.
- `floors_touch` → `updated_at`.

## Written by / read by
- Write: `components/admin/structure/FloorList.tsx` (insert/update/delete, plus bulk unit
  creation and shape rescaling) — admin-structure; `components/admin/polygon/PolygonEditor.tsx`
  (plan dims) — admin-mapping.
- Read: nested in `lib/queries.ts` `getProjectBundle` (lib-supabase), the unit page (public-site),
  inventory page (admin-inventory).
- Managed office (Phase 3): written only through the office database functions (`office_create_tower`,
  `office_set_floor_count`, `office_apply_floor_range`, `office_set_floor_plan`, refits in `private.office_refit_plan`).
