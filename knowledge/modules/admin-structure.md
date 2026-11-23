---
id: modules/admin-structure
type: module
title: Structure editor
summary: The manage screen's Structure layer - phases, blocks, buildings, floors, generated units and plot-to-phase assignment - all written from the browser through the useMutator helper.
pattern: old
files:
  - web/components/admin/structure/
  - web/components/admin/StructureEditor.tsx
tables:
  - public.phases
  - public.blocks
  - public.buildings
  - public.floors
  - public.units
  - public.unit_shapes
depends_on:
  - modules/lib-supabase
  - modules/uploads
  - modules/admin-inventory
used_by:
  - modules/admin-projects
  - flows/structure-editing
updated: 2026-11-23
---

# Structure editor

## Purpose
Edits what a project is made of: project -> block? -> building? -> floor? -> unit. Mounted
once by `projects/[id]/page.tsx` on `?layer=structure` (below the numbering form). Server
props: `project`, `buildings` (with floors, from `getProjectBundle`), `units`, seeds for
`phases`/`blocks`, and `canEdit` (`rank >= 2`).

## Key files
- `StructureEditor.tsx` — branches on `project.kind === 'plotted'`. Plotted: only Phases
  and `PhaseAssign`. Others: Phases, Blocks, Buildings (`BuildingPanel` each), `AddBuilding`,
  and `PhaseAssign` too if any unit has no building ("loose" units). Re-reads phases/blocks
  (and `units.id,phase_id`) itself after group writes. Holds one `confirmKey` for the layer.
- `structure/useMutator.ts` — THE write helper. `run(key, fn)` sets a busy key, clears the
  error, awaits `fn()` (which returns a Supabase `{error}`), records the message (or a thrown
  error) in a single layer-wide `error`, and on success calls `router.refresh()` so server
  props come back. `busy(key)` lets only the pressed control show busy; `anyBusy`; `setError`
  for client-side validation. It does NOT translate errors (no `sayError`) and does not
  serialize: a second `run` while one is in flight overwrites the key.
- `structure/GroupList.tsx` — shared list for `phases` and `blocks` (add / rename / reorder
  by rewriting `display_order` 1..n / delete). Inserts pass `project_id` AND `company_id`.
- `structure/AddBuilding.tsx` — inserts `buildings` (name, kind, `floor_height_m`, block,
  phase, footprint, `is_sellable = kind in (tower, villa)`, `display_order`).
- `structure/BuildingPanel.tsx` — edits one building; if the phase changed, a second
  update copies `phase_id` onto all `units` of that building (a flat's phase is its tower's).
  Delete building cascades floors, units, shapes (FKs ON DELETE CASCADE).
- `structure/FloorList.tsx` — floors by level range (max 80; skips existing levels; label
  from `levelLabel`; new floors get a placeholder 1200x800 plan size), bulk kind, bulk
  delete, `generate()` (1-40 units per selected EMPTY floor: one `units` insert, then one
  `unit_shapes` insert with a two-bank corridor `layout()` in plan pixels; numbers `01..`,
  `phase_id` from the building), floor plan upload, and `UnitRows` per floor.
- `structure/levels.ts` — `levelLabel` (0 -> G, -1 -> B1), `isBasement`, `suggestedKind`
  (all-negative range defaults to `parking`), month helpers (`splitMonth`, `joinMonth`
  'YYYY-MM-01', `monthLabel`). Basement/ground are LEVELS, not kinds.
- `structure/FootprintPad.tsx` — drag a RECTANGLE in site-plan pixels (origin top-left,
  y down; no flip) over the site plan image, with other buildings as backdrop. Uses stored
  `site_plan_width/height`, else measures the image, else 2000x1400. Read back by
  `lib/geo.ts` to place massing on the map.
- `structure/PhaseAssign.tsx` — select loose units grouped by phase, move them in chunks of
  100 ids (`in.(...)` lives in the URL; ~300 UUIDs would exceed limits).
- `structure/Confirm.tsx` (two-step destructive confirm), `structure/MonthField.tsx`
  (month+year selects for `possession_date`), `structure/structure.css`.

## Floor plan rescale (`setPlanDims`)
A floor plan's natural pixel size is its shapes' coordinate space. On `FileUpload.onPicked`
the image is measured (`lib/image-dims.ts`); if the stored `plan_width/height` exist and
differ, every `unit_shapes` row with that `floor_id` is scaled by (w/oldW, h/oldH) and
rounded, one sequential update per row, then the floor's dims are saved via `mut.run`.
Caveats: it runs at PICK time, before the upload finishes (ProjectFields' site-plan rescale
waits for the upload); per-row update errors are ignored; nothing is atomic.

## Data access
Browser client (`createBrowserClient`). RLS `*_editor_all` on blocks/buildings/floors/phases
= `private.can_write_project` (rank >= 2); `unit_shapes_member_all` and `units_editor_write`
likewise. Triggers fill `company_id` on blocks/buildings/floors (`inherit_company_from_project`)
and unit_shapes (`inherit_company_from_unit`); `phases` has NO company trigger, so the client
must send `company_id`. Phase/block delete: units/buildings keep living (FK SET NULL).

## Invariants and gotchas
- Phases (sales window) and blocks (physical group) are separate facts; never merge them.
- `units.identifier` is recomposed only when a unit row is written; renaming a building,
  block or floor does not rename its units (no cascade trigger).
- `generate` is two inserts; if the shapes insert fails the units remain without shapes.
- `phases_member_read` is company-wide (`company_id = member_company()`), unlike the other
  structure tables which use `can_read_project`.
