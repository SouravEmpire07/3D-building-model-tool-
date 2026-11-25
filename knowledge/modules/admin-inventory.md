---
id: modules/admin-inventory
type: module
title: Admin inventory
summary: The whole-project unit table with filters and bulk edit, the per-floor unit rows with an inline editor, and per-unit photos/documents.
pattern: old
files:
  - web/app/(admin)/admin/(dash)/projects/[id]/inventory/
  - web/components/admin/InventoryTable.tsx
  - web/components/admin/UnitBulkEdit.tsx
  - web/components/admin/UnitRows.tsx
  - web/components/admin/UnitMedia.tsx
tables:
  - public.units
  - public.buildings
  - public.floors
  - public.unit_images
  - public.unit_documents
depends_on:
  - modules/lib-auth
  - modules/lib-supabase
  - modules/uploads
used_by:
  - modules/admin-projects
  - modules/admin-structure
  - flows/unit-status-change
updated: 2026-11-25
---

# Admin inventory

## Key files
- `projects/[id]/inventory/page.tsx` — server, `force-dynamic`. A `managed_office` project is redirected to
  `/admin/projects/{id}` (Phase 6): office units are edited only in the office screens, and the database refuses
  direct `units.status` changes on them anyway (`units_guard_office_status`). NOT gated on rank (viewers
  use bulk status). Reads project (`PROJECT_COLUMNS`), `units` (`UNIT_COLUMNS`, limit 5000),
  `buildings id,name`, `floors id,building_id,level,label`; `canEdit = projectRank >= 2`.
  A project RLS hides returns `notFound()`.
- `InventoryTable.tsx` — client. Search (deferred value), building/floor/status/type
  filters, sortable columns, shift-click range selection, memoised rows. "Bulk edit"
  (editors) / "Set status" (viewers) opens `UnitBulkEdit`. Fills its parent with `h-full`
  (the shell already subtracts bars and nav). Plots show "-" for building/floor.
- `UnitBulkEdit.tsx` — portal modal. Every field has its own on/off; only enabled keys go in
  the patch. Viewers (`canEdit=false`) get status only. Editors also: type label, bedrooms,
  facing, area, `rate_override` (auto = null). Never writes `identifier` or `number`.
  Shows the exact sentence before writing. Apply: chunks of 25 ids,
  `update(patch).in('id', chunk).select('id')`; ids missing from the returned rows are
  reported as refused (RLS filters silently); a chunk that ERRORS is retried row by row so
  each failure (viewer guard, CHECK) is named.
- `UnitRows.tsx` — units of one floor (rendered by `structure/FloorList.tsx`, which passes
  `canEdit`). Per-row status `<select>` writes `units.status` immediately. "Edit" opens
  `UnitEditor` (number, type, areas, beds, facing, `rate_override`, interior plan upload to
  `floor-plans`, 360 tour URL); `isValidUnitIdentifier` blocks reserved words. Floor-level
  bulk uses `UnitBulkEdit`.
- `UnitMedia.tsx` — loaded on demand inside `UnitEditor`: `unit_images` (public `media`
  bucket, unique names, reorder via upsert) and `unit_documents` (PRIVATE `documents`
  bucket; public reads via `/api/docs/[id]`). Paths `unitPath(company_id, unit_id, ...)`.

## Data access
Browser client. RLS on `units`: insert/delete need `can_write_project`; UPDATE needs only
`can_set_status` (rank >= 1) and the BEFORE UPDATE trigger `units_guard_viewer` rejects any
column change other than status (+ `status_changed_at/by`, `updated_at`) for rank < 2, with
errcode 42501 "viewer role may only change unit status". `unit_images` / `unit_documents`
writes need `can_write_project` on the unit's project; `company_id` is filled by
`inherit_company_from_unit`. Changing area / `rate_override` fires `units_after_write` ->
`refresh_unit_total` (the modal warns that the price moves).

## Invariants and gotchas
- Status is always its own control because a viewer may change it and nothing else.
- `UnitRows`' header comment ("parent doesn't know the project rank") is stale; FloorList
  passes `canEdit`. Its "Edit" button and `UnitMedia` are not hidden for viewers; the DB
  refuses their writes.
- `UnitEditor` errors show the raw Postgres message (no `sayError`).
- Public pages see changes only after ISR (300 s); live plan updates are broken - see
  [unit-status-change](../flows/unit-status-change.md) and
  [known-issues](../decisions/known-issues.md).
