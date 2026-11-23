---
id: tables/public.unit_landlords
type: table
title: unit_landlords
summary: Join table unit ↔ landlord (ownership); internal metadata with no anon access and no v2 code.
files: [supabase/migrations/20261123000000_baseline.sql]
tables: [public.unit_landlords]
depends_on: [tables/public.units, tables/public.landlords]
updated: 2026-11-23
---

# unit_landlords

## Purpose
Many-to-many link between [units](public.units.md) and [landlords](public.landlords.md). No row
type in `web/types/db.ts`, no v2 code.

## Notable columns
- Only `unit_id`, `landlord_id` (composite primary key). No `company_id`.

## Relationships
- `unit_id` → units CASCADE; `landlord_id` → landlords CASCADE.
- The primary key leads with `unit_id`, so `landlord_id` has no index of its own.

## Access
- anon: **no policy, deliberately** (ownership is never public).
- authenticated: SELECT with `can_read_project` on the unit's project; ALL with
  `can_write_project` on the unit's project.
- The policies check only the unit side. Nothing checks that the landlord belongs to the unit's
  company — v1 had a trigger for that (`archive_private.enforce_plot_landlord_company`), v2 has
  none.

## Triggers
- None.

## Written by / read by
- Nothing in `web/`.
