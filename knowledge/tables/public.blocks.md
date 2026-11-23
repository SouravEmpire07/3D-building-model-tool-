---
id: tables/public.blocks
type: table
title: blocks
summary: Optional physical grouping of buildings inside a project ("North Block"); feeds the {block} token of unit identifiers.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.blocks]
depends_on: [modules/db-functions, tables/public.projects]
used_by: [modules/admin-structure, modules/admin-projects, flows/structure-editing]
updated: 2026-11-23
---

# blocks

## Purpose
Where a building STANDS (a physical group). Not a phase — a phase is when it is SOLD
(see [phases](public.phases.md)). Row type `Block`.

## Notable columns
- `name` — substituted for `{block}` by `private.compose_identifier` (through the unit's
  building). Renaming a block does NOT recompose existing unit identifiers.
- `display_order`.

## Relationships
- `project_id` → projects CASCADE; `company_id` → companies CASCADE.
- `buildings.block_id` → blocks SET NULL: deleting a block un-groups its buildings, never
  deletes them.

## Access
- anon: SELECT when `public.project_is_public(project_id)`.
- authenticated: SELECT `can_read_project`; ALL (insert/update/delete) `can_write_project`.
- No v2 public page reads blocks today, but the anon policy exists.

## Triggers
- `blocks_company` (BEFORE INSERT/UPDATE) → `private.inherit_company_from_project`: overwrites
  `company_id` from the project, so a client value is ignored.
- `blocks_touch` → `updated_at`.

## Written by / read by
- Write: `components/admin/structure/GroupList.tsx` (shared list editor for blocks and phases;
  insert/update/delete) — admin-structure.
- Read: `components/admin/StructureEditor.tsx` (admin-structure),
  `app/(admin)/admin/(dash)/projects/[id]/page.tsx` (admin-projects).
