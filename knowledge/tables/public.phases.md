---
id: tables/public.phases
type: table
title: phases
summary: A launch / sales window ("Phase 2") that buildings and units are assigned to; deleting one only un-assigns inventory.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.phases]
depends_on: [modules/db-functions, tables/public.projects]
used_by: [modules/admin-structure, modules/admin-projects, flows/structure-editing]
updated: 2026-11-23
---

# phases

## Purpose
When inventory is SOLD (DB comment: "A launch or sales window. Distinct from `blocks`, which is
a physical group of buildings."). A unit carries both a block (via its building) and a phase.
Row type `Phase`.

## Notable columns
- `name`, `display_order`. Nothing else — phases carry no dates.

## Relationships
- `project_id` → projects CASCADE; `company_id` → companies CASCADE.
- `buildings.phase_id` and `units.phase_id` → phases **SET NULL**: deleting a phase never deletes
  inventory. Apartments inherit the phase from their building in app code
  (`BuildingPanel.tsx` copies it onto the units); plots carry it directly.

## Access
- anon: SELECT when `public.project_is_public(project_id)`.
- authenticated: ALL `can_write_project(project_id)`; SELECT `is_staff() OR company_id =
  member_company()` — **company-scoped, unlike every other structure table** (which use
  `can_read_project`). A member with access to one project can read phases of all the company's
  projects.

## Triggers
- `phases_touch` → `updated_at`.
- **No** `inherit_company_from_project` trigger (blocks, buildings, floors have one). `company_id`
  is whatever the client sends (`GroupList.tsx` passes the project's company), and the write
  policy checks only `project_id` — so a mismatched `company_id` is possible and would make the
  company-scoped read policy show the row to the wrong tenant.

## Written by / read by
- Write: `components/admin/structure/GroupList.tsx` (insert/update/delete),
  `structure/PhaseAssign.tsx` assigns units (writes `units.phase_id`) — admin-structure.
- Read: `components/admin/StructureEditor.tsx` (admin-structure),
  `app/(admin)/admin/(dash)/projects/[id]/page.tsx` (admin-projects).
