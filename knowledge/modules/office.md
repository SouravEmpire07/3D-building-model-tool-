---
id: modules/office
type: module
title: Managed office (layered)
summary: The managed-office project type — types, pure maths, the SVG model viewer, the editor workspace and the layered screen-to-action-to-service-to-repository code. Phase 1 created drafts; Phase 2 the 3D staff view and Manyata demo; Phase 3 the editor (site, buildings, towers, floors); Phase 4 units, status, leases and lease documents.
pattern: layered
files:
  - web/types/office.ts
  - web/lib/office/
  - web/lib/slug.ts
  - web/lib/slug.test.ts
  - web/server/office/
  - web/components/admin/office/
  - web/components/office/
  - web/app/(admin)/admin/(dash)/projects/[id]/office/page.tsx
  - web/app/(admin)/admin/(dash)/projects/[id]/office/edit/page.tsx
  - web/app/(admin)/admin/(dash)/projects/[id]/office/map/page.tsx
  - supabase/migrations/20261124120000_office_editor_site.sql
  - supabase/migrations/20261124121000_office_editor_towers.sql
  - supabase/tests/office_phase3_checks.sql
  - supabase/migrations/20261124140000_office_units.sql
  - supabase/migrations/20261124141000_office_lease_documents_storage.sql
  - supabase/tests/office_phase4_checks.sql
  - web/app/api/admin/office-docs/[id]/route.ts
  - supabase/seed/manyata/
  - supabase/seed/office_demo_manyata.sql
  - supabase/tests/manyata_split_precheck.sql
  - supabase/tests/manyata_split_postcheck.sql
  - web/vitest.config.ts
  - supabase/tests/office_phase1_checks.sql
  - supabase/tests/office_landscaping_checks.sql
  - supabase/tests/office_review_fixes_2_checks.sql
  - supabase/migrations/20261201120000_office_review_fixes_2.sql
  - supabase/migrations/20261123112820_office_review_fixes.sql
tables: [public.office_projects, public.office_blocks, public.office_buildings, public.office_floors, public.office_units, public.office_leases, public.office_lease_documents, public.projects]
depends_on: [decisions/data-access-patterns, modules/db-functions, modules/lib-auth, modules/lib-supabase]
used_by: [flows/create-and-publish-project, flows/office-model-view, flows/office-edit-model, flows/office-units-leases, flows/office-public-view, modules/admin-projects]
updated: 2026-12-02
---

# Managed office

Plan and decisions: `docs/managed-office/` (phases 0–6). Phase 1 (23 Nov 2026) built the
foundations; Phase 2 the model viewer and demo data; Phase 3 (24 Nov 2026) the editor for site, buildings,
towers and floors; Phase 4 units, status and leases; Phase 5 (25 Nov 2026) the public view; Phase 6 (25 Nov 2026) live status and the status guard.

## Key files
- `web/types/office.ts` — enums and row types for the seven office tables (`type` aliases only).
  Wired into `Database` in `web/types/db.ts`.
- `web/lib/office/status.ts` — office status vocabulary: labels, colours (taken from the locked
  residential palette, no new hue), `OFFICE_STATUS_HATCHED` (notice only), and
  `OFFICE_TO_UNIT_STATUS`, which mirrors the database sync trigger. Pure; tested by `status.test.ts`.
- `web/lib/slug.ts` — `slugify()` shared by `CreateProject`, `ProjectFields` and the office service, and
  `slugTyping()` for the address field WHILE typing (keeps a trailing hyphen, so `north-campus` can be typed;
  `slugify` on every keystroke stripped it). Saved values still go through `slugify`.
- `web/lib/office/safe-action.ts` — `safeAction()`: a client awaiting a server action gets a readable
  failure instead of a thrown error (network drop, stale deploy), so forms never hang on "Saving".
- `web/server/office/repositories/office-projects.repository.ts` — the ONLY code that queries office
  tables. Built on the request's client (`createServerClient()`), so RLS applies to the caller.
- `web/server/office/services/office-projects.service.ts` — rules: name/slug/coordinates and error
  wording. Tested with an in-memory repository. The office defaults (`kind managed_office`, draft,
  `map_view_enabled false`, identifier pattern `{building}-{floor}{number}`) are fixed inside the
  database function `public.office_create_project`, which writes `projects` + `office_projects` in
  ONE transaction (no half-created project is possible).
- `web/server/office/actions/office-projects.actions.ts` — `createOfficeProjectAction` (`'use server'`):
  signed-in check, then the service.
- `web/components/admin/office/OfficeManage.tsx` — server component; the manage screen for an office
  project: header, site scale, steps 1–5 (open the editor) and step 6 **Publish** — the shared `PublishPanel` in
  its `siteOnly` form (Draft / Published only; no Map view, no residential setup list). After a successful write
  the panel calls `refreshOfficePublicAction` (`afterWrite`), which runs `revalidateOfficePublic`, so going live or
  back to draft shows at once. This is the ONLY publish control for an office project.
- `supabase/tests/office_phase1_checks.sql` — 18 database checks; safe on live (always rolls back). Check 16 turns
  the later capacity guard off for its one update; check 18 expects the Phase 4 naming pattern `{number}`.

### Maths (`web/lib/office/`, pure, Vitest)
- `geometry.ts` — area, winding (`isCCW` uses the reference renderer's rule), centroid, `splitPolygonX` (wings/parts).
- `projection.ts` — orthographic yaw/elevation camera; `toScreen`.
- `massing.ts` — wall culling (`visibleWalls`) and painter's order (`orderBackToFront`): SVG has no depth buffer.
- `camera.ts` — `ELEV` per view, `fitCamera`, `nearestAngle` (yaw is unbounded), easing.
- `scene.ts` — `buildScene(OfficeModel)` → `Scene` in metres, **centred on the site** (the camera orbits the origin);
  basements and towers without footprint/floors are skipped; floor-plan px map onto the footprint bbox. The scene
  also carries `roads` (from `office_projects.site_roads`, clipped to the site rectangle by `clipRoads`, else one
  perimeter road when there is a tower), `trees` and `roadsSource` (`'osm'` → credit line).
- `landscape.ts` — ground detail (landscaping, 27–30 Nov 2026): `parseRoads` (untrusted JSON → metres, bad roads
  skipped, at most `MAX_ROAD_POINTS` 20,000 points), `clipRoads` (Liang–Barsky to the site rectangle, splitting a road
  that leaves and re-enters — also bounds every later cost by the site's size, whatever the stored coordinates),
  `perimeterRoad(site, rings)` (fallback loop 9 m inside the site bbox; none under 60 m a side, and NONE when a
  building comes within half the road plus 6 m of it or covers it — a generated road never crosses a building),
  `plantTrees` (rows every 14 m both sides of each road except footpaths, then hashed scatter; never inside a
  building, within 6 m of an outline, on a road or within 7 m of another trunk; capped at `TREE_CAP` 1,200, thinned
  evenly — Manyata hits the cap, ~17 ms), `treeAlpha` (fade in from 7 to 10 px canopies: hidden at the overview,
  even on a 1440p screen), `treeSlots` (where each tree is painted among the buildings' back-to-front order, decided
  by rays toward and away from the camera from the trunk AND both sides of the canopy, so a tree in the notch of an
  L-shaped tower or beside the end of a long one is right from every side — 0 wrong of 3,316 in a ground-truth
  sweep), `treePlacement` (the same slots plus, per tree, the buildings in front of its canopy CENTRE and their
  distance along the view), `centreHidden` (out of sight at a given camera tilt: the centre's sight line rises
  tan(elev) per metre and meets the building below its roof), `circlePoly` (tree shadows). Deterministic: FNV-1a hash, never `Math.random`.
- `projection.ts` — also `groundBandWidth(cam, a, b, width)`: the exact on-screen width of a band lying on the
  ground (full width running away from the camera, × sin(elev) across the view); roads are stroked with it.
- `view-state.ts` — compound → tower → floor → unit, `back` (Escape), `crumbs`.
- `status.ts` — also `floorTally` / `floorTint` (all-blocked floors tint grey).

- `outline.ts` — presets in METRES (`rectangle`, `lShape`, rotated about their centre), `toPx`/`toMetres`,
  `outlineProblem` (≥ 3 corners, no self-crossing, positive area), `scaleFromTwoPoints`, corner insert/remove.
- `slabs.ts` — `slabsOf(tower)`: runs of floors with identical rings; the renderer draws one block of walls per slab.
- `pad.ts` (flat pad view: fit, pan, zoom about a point) and `editor-state.ts` (tool state machine: trace closes on
  the first corner or Enter, Backspace undoes, Escape cancels; two-point scale).
- Scene rule since Phase 3: each floor has its own `ring` (own `floors.outline`, else the footprint) and `z0..z`
  stacked from `office_floors.floor_height_m` (else the tower's height), counting the floors that exist.
- View in Map maths (design `docs/superpowers/specs/2026-12-01-office-map-view-design.md`):
  - `Scene.origin` is the site-metre point `buildScene` put at the origin (the site box centre).
  - `map-frame.ts`: `makeMapFrame({geo, sitePx, k, origin})` converts scene metres to "map metres" (Web
    Mercator distance from the origin, scaled at its latitude) and back to lng/lat; `sceneToMapFrame` converts
    a whole scene once (heights untouched); `mapCamera(cam, frame)` gives MapLibre's centre / zoom
    (`log2(zoom·C·cos φ0 / 512)`, φ0 fixed at the origin) / bearing `−yaw` / pitch `90° − elev`.
    Manyata's seed measured a degree of latitude as 110 540 m where the map uses 111 319.49 m, so its map
    frame is ~0.7 % longer north–south; skipping the conversion leaves towers up to ~7 px off.
  - `park.ts`: `parkBoundary(towers, 30)` = convex hull of every outline grown 30 m (corner arcs drawn just
    outside the circle, so nothing is closer than the margin); `clipToPark` makes it the site, cuts roads
    to it (Cyrus–Beck) and keeps the trees inside.

### Editor (`web/components/admin/office/editor/`, route `projects/[id]/office/edit`)
- `OfficeEditor` — one workspace (design D1): pad + toolbar + tabs Site / Buildings / Tower / Floors. Holds the
  outline being edited (`editing`, site px); every save → server action → `router.refresh()` → back to Select.
- `ShapePad` — SVG in SITE PIXELS (no flips): plan image or 10 m grid, outlines, draggable corners (`data-corner`),
  edges (`data-edge`, click inserts a corner), picking by `elementFromPoint`. Phase 4 reuses it on floor plans.
- `SiteSetup` (grid, plan upload/replace, two-point scale, Move all, the one-step "bring in a site plan" flow for grid
  compounds with towers — D12), `BuildingsPanel`, `TowerPanel` (+ `PresetFields`, `OutlineTools`),
  `OfficeFloorList` (range overrides of outline/height, labels, plan per floor, D14 stretch warning), `LevelDetails`.
- Side panel layout: the tabs and the result message sit in `.oe-panel-head`, pinned (`position: sticky`) at the top
  of the scrolling `.oe-panel`, so a message is visible from a Save button far down the panel. `.oe-panel` is
  `position: relative` ON PURPOSE: the visually-hidden file inputs inside it are `position: absolute`, and without a
  positioned scroller they escaped it, doubled the page height and scrolled the whole editor away. (`.oe-head` is
  the top bar — a different element; do not reuse the name.)
- Viewers (rank 1) get the same workspace read-only; the page passes `canEdit` (lib/admin.ts is server-only).

### Units, status, leases (Phase 4)
- `lib/office/units.ts` (`unitName` CODE-FFNN — FF at least two digits and never cut, so level 100 is `100`, same as
  `private.office_unit_name` since 1 Dec 2026; `unitNumberPart` reads NN back by the real prefix, never a fixed
  offset; `nextUnitNumber`, `outlineToPlan`, `splitFloor`) and
  `lib/office/status-advice.ts` (`statusAdvice`: suggestion + mismatch flag; partly let units stay quiet; a lease
  without seats covers the whole unit).
- Editor Units tab: `UnitsPanel` (pickers with mismatch counts, Whole floor / Split into N / drawn suites),
  `UnitEditor` (details, drawn vs typed area, status + suggestion, shape, delete), `LeasePanel`, `LeaseDocuments`.
  A drawing tool on this tab always starts a NEW unit (clears the selection). Opening the tab starts on the tower
  selected on the pad, else the only tower (`unitsTowerOnOpen` in `lib/office/editor-rules.ts`). A refused unit or
  tower delete disarms its red confirm button.
- 3D view: `UnitCard` shows a status menu when the page passes `projectId` + `canSetStatus` (staff pages, rank ≥ 1)
  and the suggestion for editors; the public page passes neither.
- Public view (Phase 5): `app/(public)/[company]/[project]/plan/page.tsx` branches on `kind = managed_office`, builds
  the scene with the anon static client (`getOfficeModel(…, { withPrivate: false })` → `buildScene`) and renders
  `components/office/viewer/PublicOfficeShell.tsx` (client; reads `?unit=` inside Suspense → `viewForUnit`). It passes
  only `enquiry` + `homeLink` to `OfficeViewer` — never `projectId`/`canSetStatus`/`privateByUnit`. The card shows the
  deposit (`depositLabel`, months of rent, P8) and, for available/notice units (`isEnquiryOpen`, P7), the existing
  `EnquiryForm`; Escape anywhere inside the form (`escapeKeepsCard`) does not close the card. Flow:
  [office-public-view](../flows/office-public-view.md). Rules: `lib/office/public-unit.ts`.
  Office unit URLs (`/{project}/{identifier}`) redirect to `/plan?unit=<id>`; the project landing page shows
  Units / Available now / Becoming available (`lib/office/availability.ts`, P11) and "Explore the 3D model".
- Hover details (Dec 2026): resting the mouse on a floor of the model shows that floor's details with no click —
  in Open 3D view (compound and tower views, staff and public) and in View in Map. `viewer/useFloorHover.ts` reads the
  floor under the pointer from the pick attributes (mouse and pen only; nothing while a button is held or over a
  panel) and moves `viewer/FloorHoverCard.tsx` by transform, so a mouse move re-renders React only when the floor
  changes. The card's facts (`lib/office/floor-summary.ts`: units per status, floor area, available area, lowest
  asking rent among available units) come from the scene, which holds public facts only. The renderer lights the
  hovered floor in every massing view (`hoverFloorId`); the card is `pointer-events: none`, so clicks and drags pass
  through it.
- Live status (Phase 6): `components/office/viewer/useOfficeLiveStatus.ts` + `lib/office/live-status.ts`
  (`parseLiveRow`, `applyLiveStatus`); both viewers pass `liveProjectId`. Office editor/units actions also rebuild
  the public pages (`server/office/actions/revalidate-public.ts`, `lib/office/public-path.ts`,
  `repositories/office-public.repository.ts`). The DB refuses direct `units.status` changes on office units
  (`units_guard_office_status`); residential `/inventory` and `/mapping` redirect office projects.
- 3D look and zoom (27 Nov 2026): `lib/office/facade.ts` (sun light, window bands, shadows, facade styles, mullions,
  lobby, roof plant), `zoomAt` / `panBy` / `orbitAt` / `keepInside` / `siteBox` in
  `lib/office/projection.ts`; see [office-model-view](../flows/office-model-view.md).
- `office_units.asking_deposit` is whole months 0–36 (check `office_units_asking_deposit_months`, P8).
- Server: `office-units.*` and `office-leases.*` (repository / service / actions).

### Viewer (`web/components/office/`)
- Staff 3D view (`projects/[id]/office`) reads `?tower=` → `OfficeViewer initialTowerId` → `viewForTower`: opens
  framed on that tower; an unknown id opens the compound. View in Map links its towers here.
- View in Map (`projects/[id]/office/map`; why it works this way:
  [office-map-parallel-camera](../decisions/office-map-parallel-camera.md)). Staff only, same access as the
  3D view; design
  `docs/superpowers/specs/2026-12-01-office-map-view-design.md`). It needs `projects.geo_bounds` + the site
  frame size (else 404); it loads the model WITHOUT private data. The server converts the scene once
  (`sceneToMapFrame`, `clipToPark(parkBoundary(...))`).
  - `map/OfficeMapShell.tsx` is the `ssr:false` client shell. `map/OfficeMapView.tsx` puts a MapLibre map
    (OpenFreeMap Liberty, `interactive: false`, no attribution control) under `SvgScene` and mirrors OUR camera
    onto it on every frame: `jumpTo(mapCamera(...))`, then a synchronous `redraw()` once per task (a
    microtask), so map and model never drift and two fingers do not redraw the map twice a frame.
  - `map/parallel-map.ts` `prepareParallelMap(map, park)` runs on `style.load`:
    - `setVerticalFieldOfView(0.1)` (no perspective) AND `calculateTileZoom = (z) => z` on every source. Without
      the hook, MapLibre loads zoom 8–12 tiles at a narrow lens and the street map goes blank.
    - Removes `building-3d` and keeps the flat `building` layer at zoom 13–24.
    - Adds a lawn-coloured park mask as the TOP map layer. `LAWN` is exported from `svg-renderer.ts`; the lawn
      is painted at 0.95 opacity, and without the mask map labels ghost through.
  - `SvgScene` takes an optional `getBox` (pan limit): the park box + 3 km. Our own credit line links
    OpenFreeMap / OpenMapTiles / OpenStreetMap; the page needs `tiles.openfreemap.org` in the prod CSP.
  - A style that fails before `style.load` shows "Street map unavailable — showing the model only".
  - Checked in Chrome on 1 Dec 2026: roads continue across the park edge at the overview, close up, at the lowest
    angle, rotated, and after a resize. Drag cost here (dev build) is about 27 ms of SVG plus about 8 ms of map
    per frame.
- `renderer/svg-renderer.ts` — imperative, pooled SVG (no per-frame React render); notice = hatch pattern.
  Landscaping (30 Nov 2026): ground layer = lawn (pale greyed `#e1e7d4`, never near Available `#22c55e`) → paved
  aprons (each footprint filled and stroked ~12 m wide, round joins) → roads → dashed centre line on main roads (from
  ~16 px wide) → tree shadows (from ~8 px canopies) → building shadows. Roads are round-capped strokes, each
  segment at its EXACT foreshortened width for its direction (`groundBandWidth`) and grouped by width
  (`roadWidthStep`: half-pixel steps up to 12 px, 4% steps above, so a class needs about a dozen paths at any zoom)
  — a plain stroke has one width in every direction and would draw roads running across the view too wide. (An
  earlier build drew world-space road polygons up close; it cost far more per frame for the same widths and was
  removed.) Trees are painted in the mass layer just before the building that hides them (`treeSlots`, cached and
  recomputed after a ~2° turn, keyed by tower id so a re-sort cannot misplace them), back to front inside each
  group; canopies are circles (a sphere is a circle under an orthographic camera), single round-capped dots below
  ~8 px, trunks and highlights from ~8 px; dimmed to 55% in the tower view; everything `pointer-events:none`, faded
  with the plan mix (no ground in plan views). While a tower is in focus (tower view, the glide into a floor) the
  other buildings are drawn see-through, so trees out of sight behind a building (`centreHidden` at the current
  tilt) are left out with their shadows — seen through a faded building they read as trees standing on it (owner
  report, 30 Nov 2026). In the compound view nothing is see-through and nothing is left out. Measured on Manyata (paired, one page load, 1440p-sized stage):
  landscaping adds well under 1 ms a frame at the overview (no trees there), ~2–2.5 ms zoomed in.
- `renderer/plate-fill.ts` — plate colours; a NEUTRAL base under a flattened plan (azure would tint every status).
- `renderer/camera-controller.ts` — the glide itself, clock-injected and tested: a user grab mid-glide snaps the plan
  mix to its target (else the picture freezes half massing, half plan).
- `renderer/use-camera.ts` — input (27 Nov 2026, owner: "drag vertically and horizontally"): a drag MOVES the model
  as on a map (`panBy`); right-drag or Shift / Ctrl + drag orbits about the screen centre; the wheel zooms at the
  pointer; two fingers drag, pinch-zoom and twist-turn about the fingers (`orbitAt`; the twist starts only after
  ~7°, so a plain pinch stays straight). Every user move goes through `keepInside` with `siteBox(scene.site)`, so the
  view centre stays over the site and the model cannot be dragged out of sight; a camera already outside (tall tower
  at the site edge) may come back but never jumps. Taps (< 6 px, left button / finger only), eased `goTo` (reduced
  motion → jump). The stage blocks the browser context menu because right-drag turns the model. CLAUDE.md allows this
  SVG camera easing in office viewers only (decision 28).
- `viewer/OfficeViewer.tsx` shows a small "© OpenStreetMap contributors" link (`.ov-credit`, in the bottom
  gutter under the panels) whenever `scene.roadsSource === 'osm'` — ODbL requires the credit; staff and public.
- `viewer/OfficeViewer.tsx` + Breadcrumb, FloorSelector, UnitCard (staff-only block), Legend; `viewer.css` scoped to
  `.ov-root`, ivory palette, no dark mode.
- Picking uses `document.elementFromPoint` and `data-tower` / `data-floor` / `data-unit`; labels ignore pointer events.

### Demo data
- `supabase/seed/manyata/build_seed.py` turns `buildings.csv`, `availability.csv` and OSM outlines
  (`osm_buildings.json`, © OpenStreetMap contributors, ODbL) into `supabase/seed/office_demo_manyata.sql` — company
  `office-demo`, project `manyata-tech-park` (draft). Safe to re-run (deletes the project first). Every lease's notes say
  the terms are illustrative (decision 31).
  Since decision 33 every lettable tower except C4/D4/G3/L6 is split into modelled units by floor-plate size
  (`split_expected.json`; `check_seed.py` guards it). The live split was applied once by `split_live.sql` (generated by `split_live.py`) and verified by
  `supabase/tests/manyata_split_precheck.sql` / `_postcheck.sql` (generated by `compare_split.py`). Demo: 34 towers,
  664 units, 598 leases.

## Data access

- Edits: `office-editor.actions.ts` → `office-editor.service.ts` (validation; `OFFICE:*` refusals → sentences) →
  `office-editor.repository.ts` → database functions office_set_grid, office_set_scale, office_replace_site_image, office_import_site_image, office_move_all, office_create_tower, office_update_tower, office_set_floor_count, office_delete_tower, office_apply_floor_range, office_set_floor_plan
  (all SECURITY INVOKER with an explicit `can_write_project` check raising 42501), plus single-row writes for
  building names/order, floor labels and placeholder details.
- Create: `CreateProject` (office tile) → `safeAction(createOfficeProjectAction)` → service →
  repository → `rpc('office_create_project')` → `projects` + `office_projects` atomically.
- Read: `projects/[id]/page.tsx` → `getOfficeProject` → repository → `office_projects`.
- Model: `projects/[id]/office/page.tsx` → `getOfficeModel` (`office-model.repository`, by project, paged) →
  `buildScene` on the server → `OfficeViewer`. Every paged read ends its ORDER BY with a unique column (OFFSET paging
  over ties repeats or skips rows). Lease facts (`privateByUnit`) only for rank ≥ 2, passed separately.
- The browser never queries office tables (future exception: the realtime status subscription).

## Invariants

- `floors → units` and `floors → unit_shapes` CASCADE: every editor path that removes floors or a tower refuses
  while any unit exists (`OFFICE:has_units`). A blank floor plan is 10 px per metre of its own outline and is refitted
  (unit shapes rescaled) when that outline changes; a floor with a plan image keeps the image size.
- Residential code is not routed through this module and keeps the `old` pattern.
- `office_leases` / `office_lease_documents` are staff-only: never add an anon policy, never select
  them from a public page.
- `units.status` for an office unit is owned by the sync trigger; office screens change
  `office_units.office_status`, never `units.status`.

## Entry points
- `/admin/projects/new` (Managed office tile) and `/admin/projects/[id]` (branches to `OfficeManage`
  when `project.kind === 'managed_office'`).
- Tests: `cd web && pnpm test`; database: run the check script with the Supabase MCP `execute_sql`.
