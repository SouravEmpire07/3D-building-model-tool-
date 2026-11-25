---
id: modules/admin-mapping
type: module
title: Polygon mapping editor
summary: Leaflet CRS.Simple editor for drawing unit polygons on the site plan or a floor plan, with the single y-axis flip in lib/leaflet-coords.ts.
pattern: old
files:
  - web/app/(admin)/admin/(dash)/projects/[id]/mapping/
  - web/components/admin/polygon/
  - web/lib/leaflet-coords.ts
tables:
  - public.units
  - public.unit_shapes
  - public.floors
  - public.projects
depends_on:
  - modules/lib-auth
  - modules/lib-supabase
  - modules/proxy-and-tenancy
used_by:
  - modules/admin-projects
  - flows/polygon-mapping
updated: 2026-11-25
---

# Polygon mapping editor

## Key files
- `projects/[id]/mapping/page.tsx` — server. A `managed_office` project is redirected to `/admin/projects/{id}`
  (Phase 6). `projectRank < 2` renders a "needs edit access"
  panel instead of the canvas. Otherwise `getProjectBundle()` (project, buildings+floors,
  units, shapes) -> `MappingShell`. Note the bundle reads `unit_shapes` by `company_id`
  with limit 10000 and narrows to the project in JS (no `project_id` on that table).
- `polygon/MappingShell.tsx` — client. Builds SURFACES: always the site plan (units with
  `floor_id` null), then one per floor of every building. Each has image, stored size,
  its units and `mapped` = units with a shape on THAT surface. Opens on the first surface with
  artwork and unmapped units. Refuses below 768px (`useWideEnough`, null until measured so
  Leaflet never mounts into a 0px box). `drawsOnSite` = plotted, mixed, or no buildings.
  Loads `PolygonEditor` via `next/dynamic` `ssr:false`, rendered from ONE tree position
  (guidance passed as the `hint` prop) so React never remounts Leaflet.
- `polygon/PolygonEditor.tsx` — client, ~1300 lines. `L.CRS.Simple`; the image's NATURAL
  size is the pixel space (stored size only a fallback); a mismatch banner offers
  `saveStoredDims()` (writes `floors.plan_width/height` or `projects.site_plan_width/height`
  WITHOUT rescaling shapes). Modes view/draw/name. `reconcile()` keeps object identity across
  `router.refresh()` payloads so layers are not rebuilt.
- `lib/leaflet-coords.ts` — the only y flip in v2: `imageBounds(w,h) = [[0,0],[h,w]]`,
  `pixelToLatLng: lat = h - y`, `latLngToPixel: y = round(h - lat)`, `latLngsToPolygon`
  clamps vertices to the image.

## Writes (browser client)
- `saveNew()` — target an existing unit (no shape yet on this surface) or create one:
  `units.insert` with `building_id` = floor's building, `floor_id` = surface floor,
  `number`, `area_sqft`, status `available` (beds/type only on floors). Then
  `unit_shapes.insert` with `is_primary = !(unit already has a primary shape)`. If the shape
  insert fails, a new unit remains without a shape (toast says so).
- `saveShapes()` — update `polygon` of each selected shape (parallel).
- `setStatus()` — `units.update({status}).in('id', ids)`.
- `removeShapes()` (unit kept) / `deleteUnits()` (cascades shapes).

## Rules that apply
- RLS `unit_shapes_member_all`: `can_write_project` of the unit's project; `units_editor_write`
  / `units_editor_delete`: `can_write_project`. `company_id` filled by triggers.
- `unit_shapes_unit_id_floor_id_key` UNIQUE(unit_id, floor_id) and
  `unit_shapes_one_primary_idx` (one primary per unit). With `floor_id` null, Postgres
  treats NULLs as distinct, so the editor's own "already has a shape" check is what stops a
  second site-plan shape.
- `units_project_id_identifier_key` UNIQUE and `units_identifier_not_reserved` CHECK; the
  editor pre-checks `isValidUnitIdentifier` and duplicate numbers on the surface only.

## Invariants and gotchas
- Stored polygons are `[[x,y]]` image pixels, origin top-left, y down. Never flip anywhere
  else (viewer, map, `lib/geo.ts`).
- Site-plan image replacement rescales shapes in `ProjectFields`; floor plan replacement in
  `FloorList.setPlanDims` (see [admin-structure](admin-structure.md)).
