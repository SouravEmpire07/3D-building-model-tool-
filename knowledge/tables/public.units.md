---
id: tables/public.units
type: table
title: units
summary: The sellable thing (plot, flat, villa) — status, area, pricing inputs and the trigger-maintained identifier and total price.
files: [supabase/migrations/20261123000000_baseline.sql, supabase/migrations/20261125120000_office_realtime_and_status_guard.sql, web/types/db.ts]
tables: [public.units]
depends_on: [modules/db-functions, tables/public.projects, tables/public.buildings, tables/public.floors, tables/public.phases]
used_by: [modules/admin-inventory, modules/admin-structure, modules/admin-mapping, modules/admin-projects, modules/platform-console, modules/public-site, modules/site-plan-viewer, modules/project-map, modules/seo, modules/api-public, modules/lib-supabase, flows/unit-status-change, flows/site-plan-live-status, flows/structure-editing, flows/polygon-mapping]
updated: 2026-11-25
---

# units

## Purpose
The leaf of the inventory tree project → block? → building? → floor? → unit. Only `project_id`
is mandatory, so a plot (no building/floor) and a flat (building + floor) are the same row type.
Row type `Unit` in `web/types/db.ts`.

## Notable columns
- `identifier` — **never written by a client**. `units_before_write` recomputes it on every
  insert/update from `projects.identifier_pattern` via `private.compose_identifier`
  (`{block}`, `{building}`, `{floor}`, `{number}`, stray separators trimmed). Unique per project;
  CHECK `units_identifier_not_reserved` forbids `plan`, `map`, `documents` (mirrors
  `RESERVED_UNIT_SLUGS` in `web/lib/tenant.ts`).
- `number` — the human input the identifier is built from. Managed office projects use pattern `{number}`
  and their functions write the full name `CODE-FFNN` here (`private.office_unit_name`).
- `status` (enum `unit_status`), `status_changed_at` (stamped by trigger on a status change),
  `status_changed_by` (FK to members — **nothing writes it**: no trigger, no app code).
- `area_sqft` (> 0) — THE pricing area (super built-up for a flat, plot area for a plot).
- `rate_override` — replaces the computed rate. `total_price` is a **cache** kept by triggers
  through `public.unit_total_price`; the app must not write it.
- `phase_id` — set directly for plots; apartments get it copied from their building
  (`BuildingPanel` updates `units.phase_id` when the building's phase changes).
- CHECK `units_floor_needs_building`: a floor implies a building.

## Relationships
- `project_id` → projects CASCADE; `company_id` → companies CASCADE (filled by trigger).
- `building_id` → buildings **CASCADE**, `floor_id` → floors **CASCADE**: deleting a building or a
  floor deletes its units (and their shapes, images, documents, overrides, landlord links).
- `phase_id` → phases SET NULL; `status_changed_by` → members SET NULL.
- Children: unit_shapes, unit_images, unit_documents, charge_overrides, unit_landlords (all
  CASCADE); `enquiries.unit_id` SET NULL.

## Access
- anon: SELECT when `public.project_is_public(project_id)` (published project, active company).
- authenticated: SELECT `can_read_project` (rank ≥ 1); INSERT and DELETE `can_write_project`
  (rank ≥ 2); UPDATE `can_set_status` (rank ≥ 1) — the policy lets a viewer update, and the
  `units_guard_viewer` trigger narrows that to status only.
- service role: bypasses RLS (`/api/docs/[id]` and `/api/og` read units).

## Triggers
- `units_before_write` (BEFORE INSERT/UPDATE) → `private.units_before_write`: copies
  `company_id` from the project, recomposes `identifier`, stamps `status_changed_at`, sets
  `updated_at`.
- `units_guard_office_status` (BEFORE UPDATE OF status, Phase 6) → `private.units_guard_office_status`: in a
  `managed_office` project `status` may change only through `office_units_sync_unit_status` (trigger depth 2); any
  direct change — residential inventory, bulk edit, mapping, a script, even as `postgres` — raises
  `OFFICE:status_via_office`. Change the office status instead.
- `units_guard_viewer` (BEFORE UPDATE) → `private.units_guard_viewer`: if the caller lacks
  `can_write_project`, any change besides `status`/`status_changed_at`/`status_changed_by`/
  `updated_at` raises 42501. Skipped when `pg_trigger_depth() > 1` (trigger-driven re-pricing).
- `units_after_write` (AFTER INSERT/UPDATE) → `private.units_after_write`: `refresh_unit_total`
  on insert or when `area_sqft`, `rate_override` or `floor_id` changes.
- Re-pricing is also driven from the `projects`, `charge_templates` and `charge_overrides` triggers.

## Gotchas
- Identifiers go stale: nothing recomposes them when a building/block is renamed, a floor
  relabelled or `identifier_pattern` changed (`web/components/admin/project/ProjectFields.tsx:222`
  only updates the project). The next write to the unit recomputes it — so a **viewer's** status
  change on such a unit trips the guard, because the identifier now differs (inference from
  trigger order: BEFORE triggers fire alphabetically, `units_before_write` first).
- Realtime: `SitePlanViewer` subscribes to UPDATEs on `units`, but the `supabase_realtime`
  publication contains no tables, so nothing arrives (see
  [known issues](../decisions/known-issues.md)).

## Written by / read by
- Write: `components/admin/UnitRows.tsx`, `UnitBulkEdit.tsx` (admin-inventory);
  `structure/FloorList.tsx` (bulk insert), `BuildingPanel.tsx`, `PhaseAssign.tsx`
  (admin-structure); `polygon/PolygonEditor.tsx` insert/update/delete (admin-mapping).
- Read: `lib/queries.ts` `listUnitsForProject` / `getProjectBundle` (lib-supabase, feeding
  public-site, site-plan-viewer, project-map, admin-mapping), public company and unit pages,
  inventory and projects pages, `ProjectFields` (admin-projects), platform dashboard and company
  page (platform-console), `app/api/og` (seo), `app/api/docs/[id]` (api-public).
