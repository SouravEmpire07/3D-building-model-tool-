---
id: flows/structure-editing
type: flow
title: Structure editing
summary: How phases, blocks, buildings, floors and generated units are written from the Structure layer through useMutator, and what the database does with each write.
files:
  - web/components/admin/StructureEditor.tsx
  - web/components/admin/structure/useMutator.ts
  - web/components/admin/structure/GroupList.tsx
  - web/components/admin/structure/AddBuilding.tsx
  - web/components/admin/structure/BuildingPanel.tsx
  - web/components/admin/structure/FloorList.tsx
  - web/components/admin/structure/PhaseAssign.tsx
tables:
  - public.phases
  - public.blocks
  - public.buildings
  - public.floors
  - public.units
  - public.unit_shapes
depends_on:
  - modules/admin-structure
  - modules/admin-projects
  - modules/db-functions
updated: 2026-11-23
---

# Structure editing

Every write below is a browser-client call wrapped in `mut.run(key, fn)`
(`structure/useMutator.ts`): busy key on, error cleared, `fn()` awaited, message stored on
failure, `router.refresh()` on success so the manage page re-renders with fresh
`buildings`/`units`. All RLS checks are `private.can_write_project(project_id)` (rank >= 2)
unless noted; `canEdit=false` hides the controls for viewers.

## Steps
1. **Load** — `projects/[id]/page.tsx?layer=structure` passes project, `bundle.buildings`
   (with floors), `bundle.units`, seeded `phases`/`blocks`, `canEdit`. `StructureEditor`
   also re-reads phases/blocks and, if there are loose units, `units.id,phase_id`.
2. **Phase / block** — `GroupList` add: insert `{project_id, company_id, name,
   display_order}` into `phases` or `blocks` (RLS `phases_editor_all` / `blocks_editor_all`).
   `blocks_company` trigger re-derives `company_id`; phases have no such trigger. Rename,
   reorder (rewrites `display_order` 1..n), delete. Delete leaves buildings/units with
   `block_id`/`phase_id` NULL (FK SET NULL). `onChanged` re-reads groups.
3. **Add building** (non-plotted) — `AddBuilding` inserts `buildings` with optional
   `FootprintPad` rectangle (site-plan pixels). Trigger `buildings_company`.
4. **Edit building** — `BuildingPanel.save`: update `buildings`; when the phase changed, a
   second update sets `units.phase_id` for every unit with that `building_id`. That unit
   update passes RLS `units_viewer_update` (`can_set_status`) and `units_guard_viewer`
   (writer has rank >= 2); `units_before_write` recomposes each unit's identifier as a side effect.
5. **Floors** — `FloorList.addFloors`: insert one `floors` row per missing level in the
   range (label `levelLabel`, kind `suggestedKind` unless chosen, plan 1200x800). Bulk
   `update({kind})` / `delete()` by selected ids; floor delete cascades units and shapes.
6. **Generate units** — `FloorList.generate`: for selected EMPTY floors, insert
   `count` units each (`number` 01.., `phase_id` from building, status `available`); RLS
   `units_editor_write`; `units_before_write` sets `company_id`, composes `identifier`
   (`compose_identifier` from `identifier_pattern`, block/building name, floor label,
   number); `units_after_write` runs `refresh_unit_total`. Then insert `unit_shapes` with a
   corridor layout in the floor's plan pixels (`unit_shapes_company` trigger).
7. **Floor plan** — `FileUpload` to `floor-plans` at `floorPath(company, project, floor, 'plan.*')`.
   `onPicked`: `setPlanDims` measures the image and rescales that floor's shapes if the
   stored size differs, then saves `plan_width/height`. `onUploaded`: save `plan_image_url`.
8. **Plot phases** — `PhaseAssign.moveTo`: `units.update({phase_id}).in('id', chunk)`,
   chunks of 100; local map updated via `onAssigned`.

## Failure cases
- `useMutator` shows the raw Postgres message (no `sayError` translation).
- `generate`: units inserted but shapes insert failed -> units exist with no shape.
- Duplicate identifier (e.g. pattern without `{floor}`) -> `units_project_id_identifier_key`
  23505 on generate.
- Renaming a building/block/floor or changing the pattern does NOT recompose existing
  identifiers until each unit row is next written.
- `setPlanDims` rescales at pick time, before the upload succeeds, and ignores per-row errors.
