---
id: tables/public.office_blocks
type: table
title: office_blocks
summary: Building-level office details (side table of blocks). Placeholder fields until the owner supplies the real list.
files: [supabase/migrations/20261123111232_office_tables.sql, web/types/office.ts]
tables: [public.office_blocks]
depends_on: [modules/db-functions, modules/office, tables/public.blocks]
used_by: [modules/office]
updated: 2026-11-23
---

# office_blocks

## Purpose
One optional row per `blocks` row of an office project. "Building" in office language.

## Notable columns
- `description`, `amenities` — placeholders (decision 26).

## Relationships
- `block_id` PK → blocks CASCADE; `project_id` → projects CASCADE; `company_id` → companies CASCADE.

## Access
- anon: SELECT when `public.project_is_public(project_id)` (published project of an active company).
- authenticated: SELECT with `private.can_read_project`; INSERT/UPDATE/DELETE with `private.can_write_project`.
- Grants: anon SELECT only; authenticated SELECT/INSERT/UPDATE/DELETE; service_role ALL.

## Triggers
- `office_blocks_a_ownership` (BEFORE INSERT/UPDATE) → `private.office_inherit_ownership`: copies `project_id`/`company_id` from the parent; a parent hidden by RLS is refused (42501).
- `office_blocks_b_touch` (BEFORE UPDATE) → `private.touch_updated_at`.

## Written by / read by
- Nothing writes it yet (Phase 3 editor).
