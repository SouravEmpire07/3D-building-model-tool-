---
id: tables/public.landlords
type: table
title: landlords
summary: Company-wide list of land owners, linked to units through unit_landlords; internal admin metadata, never public.
files: [supabase/migrations/20261123000000_baseline.sql]
tables: [public.landlords]
depends_on: [tables/public.companies]
used_by: [tables/public.unit_landlords]
updated: 2026-11-23
---

# landlords

## Purpose
Who owns which plot (joint-development land owners). Carried over from v1 as a schema only:
v2 has **no UI and no code** for it, and no row type in `web/types/db.ts`.

## Notable columns
- `name`, `color` (nullable; v1's `#rrggbb` CHECK and `(company_id, name)` unique key were not
  carried over).

## Relationships
- `company_id` → companies CASCADE.
- `unit_landlords.landlord_id` → landlords CASCADE.

## Access
- anon: **no policy, deliberately** — ownership must never be visible on public pages (CLAUDE.md
  security invariant). Do not add one.
- authenticated: SELECT `is_staff() OR company_id = member_company()`; ALL
  `is_staff() OR is_owner_of(company_id)` — only the company owner (or staff) may edit, whereas
  linking a landlord to a unit (`unit_landlords`) only needs project write.

## Triggers
- None.

## Written by / read by
- Nothing in `web/`. v1 code that used it is in `archive/v1/` (not built).
