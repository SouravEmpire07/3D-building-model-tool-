---
id: flows/unit-status-change
type: flow
title: Unit status change
summary: An admin or viewer changes a unit's status from the inventory table, floor rows or the mapping editor; RLS lets rank 1+ update, units_guard_viewer limits viewers to status, and the public site catches up by ISR because realtime is dead.
files:
  - web/components/admin/InventoryTable.tsx
  - web/components/admin/UnitBulkEdit.tsx
  - web/components/admin/UnitRows.tsx
  - web/components/admin/polygon/PolygonEditor.tsx
  - web/components/site-plan/SitePlanViewer.tsx
tables:
  - public.units
  - public.project_members
depends_on:
  - modules/admin-inventory
  - modules/admin-mapping
  - modules/db-functions
  - modules/site-plan-viewer
updated: 2026-11-23
---

# Unit status change

Status values are exactly `available, booked, sold, blocked, negotiation` (enum
`unit_status`; colours locked). Any member with rank >= 1 on the project may change status.

## Entry points (all browser client)
- **Inventory table** — `/admin/projects/{id}/inventory` (not rank-gated).
  `InventoryTable` selection -> `UnitBulkEdit` with `canEdit = rank >= 2`. A viewer sees only
  the status field. `apply()` sends `update({status}).in('id', chunk25).select('id')`.
- **Floor rows** — Structure layer -> building -> floor -> Units: `UnitRows.setStatus` per row
  (`update({status}).eq('id')`), or the floor bulk action (`UnitBulkEdit`).
- **Mapping editor** — `PolygonEditor.setStatus` for selected shapes' units (editors only;
  the mapping page refuses rank < 2).

## Database path
1. **RLS** `units_viewer_update` (UPDATE, USING and WITH CHECK `private.can_set_status(project_id)`
   = `project_rank >= 1`). Rows that fail USING are silently skipped, not errored - which is
   why `UnitBulkEdit` compares the returned ids and reports the missing ones as refused.
2. **Rank** `private.project_rank(p)` (SECURITY DEFINER): 4 staff (`is_staff()`) or active
   owner of the project's company; else `project_members.role` admin 3 / editor 2 /
   viewer 1; else 0. Mirrored client-side by `lib/admin.ts` `projectRank()`.
3. **BEFORE UPDATE triggers**, in name order:
   - `units_before_write` - re-derives `company_id` from the project, RECOMPOSES
     `identifier` via `compose_identifier`, sets `status_changed_at = now()` when status
     changed, `updated_at = now()`.
   - `units_guard_viewer` - skipped when `pg_trigger_depth() > 1`; passes when
     `can_write_project`; otherwise compares NEW vs OLD as jsonb minus `status`,
     `status_changed_at`, `status_changed_by`, `updated_at` and raises 42501
     "viewer role may only change unit status" on any other difference.
4. **AFTER** `units_after_write` - `refresh_unit_total` only on insert or area /
   `rate_override` / `floor_id` change, so a status change does not reprice.
5. **Client** - `router.refresh()` re-renders the admin page; `UnitBulkEdit` shows
   "N updated / M refused" with per-unit reasons.

## Reaching the public site
- `SitePlanViewer` subscribes to `postgres_changes` UPDATE on `public.units` filtered by
  `project_id`, but the `supabase_realtime` publication contains NO tables, so nothing
  arrives (known issue, [known-issues](../decisions/known-issues.md)).
- No admin write calls `revalidatePath`; public pages (`revalidate = 300`) show the new
  status after the ISR window.

## Failure cases and oddities
- Viewer touching any other column (e.g. `UnitEditor` save) -> 42501, translated by
  `project/errors.ts` `sayError` where used; `UnitRows`/`UnitBulkEdit` show the raw text.
- Because `units_before_write` runs BEFORE the guard and recomposes `identifier`, a viewer's
  status change on a unit whose identifier is stale (building/floor/block renamed or pattern
  changed since the unit was last written) makes `identifier` differ, and the guard refuses
  it. An editor's write fixes it.
- `status_changed_by` is never set: no trigger or client writes it, despite the guard's comment.
- Rank 0 (no grant, not owner, not staff): RLS hides the project entirely; inventory page 404s.
