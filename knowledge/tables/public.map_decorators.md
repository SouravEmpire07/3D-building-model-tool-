---
id: tables/public.map_decorators
type: table
title: map_decorators
summary: Extra geo-placed images on a project's map (v1 feature); the table exists in v2 but nothing reads or writes it.
files: [supabase/migrations/20261123000000_baseline.sql]
tables: [public.map_decorators]
depends_on: [modules/db-functions, tables/public.projects]
updated: 2026-11-23
---

# map_decorators

## Purpose
v1 let admins drop decorative image overlays (with optional cutout) on the map. v2's
`GeoTagModal` deliberately has no decorators, so this table is unused: no row type in
`web/types/db.ts`, no queries in `web/`.

## Notable columns
- `image_url` (not null), `cutout_image_url`, `geo_bounds` (jsonb), `opacity` (default 1),
  `display_order`. No `updated_at`.

## Relationships
- `project_id` → projects CASCADE; `company_id` → companies CASCADE.

## Access
- anon: SELECT when `public.project_is_public(project_id)`.
- authenticated: SELECT `can_read_project`; ALL `can_write_project`.

## Triggers
- `map_decorators_company` (BEFORE INSERT/UPDATE) → `private.inherit_company_from_project`.

## Written by / read by
- Nothing in `web/`.
