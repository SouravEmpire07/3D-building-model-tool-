---
id: modules/project-map
type: module
title: Project map (/map)
summary: The per-project MapLibre view at /{project}/map — site plan draped on the map, 3D towers with a cut floor view whose plan is drawn at real altitude by a custom WebGL layer, and company landmarks with OSRM driving distances.
pattern: server
files:
  - web/app/(public)/[company]/[project]/map/
  - web/components/map/
  - web/lib/map/
  - web/lib/geo.ts
tables:
  - public.projects
  - public.buildings
  - public.floors
  - public.units
  - public.unit_shapes
  - public.landmarks
depends_on:
  - modules/lib-supabase
  - modules/public-site
  - modules/seo
  - modules/app-shell
used_by:
  - modules/admin-projects
updated: 2026-11-23
---

# Project map

## Purpose
Shows a project where it really is: neighbourhood basemap, the site plan and plot polygons draped on
the ground, buildings as 3D extrusions, a drill-down into a building and a floor (plan drawn at the
floor's true height, unit plates on it, list rail beside), facing badges, and "what's nearby".

## Key files
- `map/page.tsx` → Server Component (`revalidate = 300` + empty `generateStaticParams`). Reads with
  `createStaticClient()`: company, project, `getProjectBundle`, and `landmarks` by `company_id`.
  `notFound()` when `projects.map_view_enabled` is false. Passes `NEXT_PUBLIC_MAPTILER_KEY` and the
  white logo (`logo_white_url ?? logo_url`) to `ProjectMap`.
- `components/map/ProjectMap.tsx` (~1100 lines, `'use client'`) → owns the `maplibregl.Map`, a
  `View` state machine (`map` → `site` / `plot` / `building` / `floor`), sources `bld` (towers) and
  `slab` (unit plates, `promoteId: 'uid'` so selection/hover are feature-state), the project pin
  marker, camera moves, and all child layers. Imported directly by the page — it is NOT behind a
  `next/dynamic({ssr:false})` shell like the plan viewer.
- `elevated-plan-layer.ts` → MapLibre `CustomLayerInterface` (id `floorplan-3d`) drawing the floor
  plan as a textured quad at altitude. `FloorPlanOverlay.tsx` drives it and falls back to a
  ground-draped image source (`floorplan-raster`) via `onFallback` when GL/texture/image fails;
  ProjectMap then flattens the whole floor view (`flatFloorId`, `topDown = true`).
- `CutSection.tsx` → stump of the tower below the cut ('section') or a lit storey band you can click
  ('band'). The mass above the cut is REMOVED, not ghosted (translucent extrusions still write depth).
- `altitude.ts` → `FLOOR_STACK` / `FLOOR_PITCH` and `liftedCamera()` (corrects `cameraForBounds`,
  which answers for the ground, for a floor tens of metres up), `groundAnchorFor` for markers.
- `FacingBadges.tsx` (N/E/S/W markers at the unit bbox's edge midpoints, re-anchored for altitude),
  `UnitRail.tsx` (`React.memo` list of the floor's units; bidirectional selection with the plates),
  `NearbyPanel.tsx`, `LandmarkLayer.tsx` (landmark pins), `LandmarkRoute.tsx` (route lines +
  distance badges only), `map-theme.ts` (`SELECT_COLOR #38b6ff`, `SECTION_MASS`), `map-chrome.css`,
  `landmark-pin.css`.
- `lib/map/site-plan-layer.ts` → `attachSitePlanLayer`: image = `map_overlay_image_url ??
  site_plan_image_url` placed by `geo_bounds`, plus plot polygons (`floor_id IS NULL` shapes only);
  raster and polygons share one fade band, zoom 14.4 → 16.4.
- `lib/map/landmark-routing.ts` → `fetchReach` (one OSRM `/table` call for all landmarks, batches of
  90) and `fetchRoute` (one `/route` for the picked landmark); 8 s timeout; every failure degrades to
  a haversine distance flagged `approx`, never an error. `lib/map/landmark-icons.tsx` → glyph set.
- `lib/geo.ts` → `siteToLngLat` (site pixels → lng/lat via `geo_bounds`, y down from north, no flip),
  `floorToLngLat` (floor pixels → building footprint bbox → site), `levelAltitude`,
  `buildingHeight` (`floor_height_m`, default 3.2), `footprintCentre`, `closeRing`, and
  `deriveGeoBounds` (used by admin `components/admin/project/ProjectFields.tsx`).

## Data access
Server-side anon reads only; the client never calls Supabase (no realtime here, so statuses are as of
the last ISR render). `landmarks_anon_read` = `company_is_active(company_id)`; everything else via
`project_is_public`. External calls from the browser: Maptiler raster tiles
(`api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png`) and `router.project-osrm.org` — both must stay in
the CSP `connect-src` in `web/next.config.ts`.

## Why the elevated-plan layer is built this way
MapLibre drapes every raster on the ground; a custom layer is the only way to draw at altitude
(owner-authorised exception to the no-WebGL rule; own GL context, no new dependency). Load-bearing:
(a) vertices are stored LOCAL to the quad centre and the centre translation is folded into the
Float64 matrix in JS before the float32 upload — absolute mercator coords lose ~14 px;
(b) `renderingMode: '3d'` gives the fill-extrusion depth mode, and the layer sets no depth/blend
state of its own; it writes depth on purpose and `discard`s texels with alpha < 0.02; colour is
premultiplied. Corners are `floorToLngLat` of the plan's pixel corners, the same transform as the
unit polygons, so drawing and plates cannot drift. Layer order: stump under `slab-fill`, elevated
plan under `slab-3d`.

## Invariants and gotchas
- Not georeferenced (`geo_bounds` + site plan dims missing) ⇒ a "not on the map yet" panel; a project
  with bounds but no `latitude/longitude` never creates the map at all.
- `map_view_enabled` gates only this route; `/plan` is always available. Any query that links to the
  map must select it (`PROJECT_COLUMNS` does).
- `geo_bounds` has no rotation: off-north plans must be fixed where authored. A footprint traced at a
  different aspect ratio than the floor plan stretches the plan (shapes stretch with it).
- Markers: never transform or position the marker root (shifts the anchor / breaks maplibre's
  absolute positioning); style marker DOM with literal colours because `.map-cinema` redeclares tokens.
- `LandmarkRoute` must not draw landmark pins (`LandmarkLayer` does) — duplicate-pin bug from v1.
- Route layer ids are fixed constants (`landmark-route-line`, `-dash`) because other layers anchor to them.
- Selection uses azure, never a status colour.

## Entry points
`/{project}/map` from `ExploreTiles` / `ProjectNav` when `map_view_enabled`.
