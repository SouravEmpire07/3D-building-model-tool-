---
id: tables/public.unit_images
type: table
title: unit_images
summary: Ordered gallery images of a unit (public URLs in a public bucket).
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.unit_images]
depends_on: [modules/db-functions, tables/public.units]
used_by: [modules/admin-inventory, modules/public-site, modules/lib-supabase, flows/file-upload]
updated: 2026-11-23
---

# unit_images

## Purpose
Photo gallery for the unit detail page. Row type `UnitImage`.

## Notable columns
- `image_url` — stored public URL of an uploaded file (uploads go through signed URLs, see
  [uploads](../modules/uploads.md)).
- `display_order` — gallery order; `UnitMedia.tsx` rewrites it with an upsert when reordering.

## Relationships
- `unit_id` → units CASCADE; `company_id` → companies CASCADE.

## Access
- anon: SELECT when the unit's project passes `public.project_is_public`.
- authenticated: SELECT with `can_read_project` on the unit's project; ALL with `can_write_project`.

## Triggers
- `unit_images_company` (BEFORE INSERT/UPDATE) → `private.inherit_company_from_unit`.
- No `updated_at` column, no touch trigger.

## Written by / read by
- Write: `components/admin/UnitMedia.tsx` (insert/delete/reorder) — admin-inventory.
- Read: `lib/queries.ts` `getUnitImages` (lib-supabase) for the unit page (public-site);
  `UnitMedia.tsx`.
