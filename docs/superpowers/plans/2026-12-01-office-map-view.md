# View in Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A staff "View in Map" page that shows a managed-office park's unchanged SVG model standing on a free
OpenFreeMap street map at its real position, driven by our parallel camera.

**Architecture:** MapLibre renders the street map underneath with a 0.1° lens (no perspective) and a tile-zoom hook,
and every camera frame is mirrored from our office camera. The park is converted into the map's even "map metres"
once on the server, clipped to a park outline, and drawn by the existing `SvgRenderer` on top. The map position lives in
`projects.geo_bounds`; the editor's site edits keep it in step.

**Tech Stack:** Next.js 16, React 19, TypeScript strict, Vitest (node), maplibre-gl 5.24, Supabase (SQL via the
`xplore-supabase` MCP), Python 3 for the seed script.

**Spec:** `docs/superpowers/specs/2026-12-01-office-map-view-design.md` (approved 2026-12-01).

## Global Constraints

- `maplibre-gl` stays `^5.24.0`. No new dependency, no 3D library, `SvgRenderer` unchanged.
- Street map: `https://tiles.openfreemap.org/styles/liberty`. Credit line *OpenFreeMap © OpenMapTiles Data from
  OpenStreetMap* must be visible.
- Production CSP (`web/next.config.ts`) `connect-src` gains `https://tiles.openfreemap.org`.
- `next/dynamic` with `ssr: false` only inside a `'use client'` shell.
- Live database = production. Changes allowed:
  - Manyata's `geo_bounds` (one row);
  - the §1b migration.
  - DB checks are live-safe: one `DO` block that always ends by raising, so it rolls back.
- No lease data on the map: load the model with `withPrivate: false`.
- The page is for staff only, with the same access rule as the 3D view page.
- `knowledge/` updated in the same commit as the code; `node knowledge/check.mjs --strict` passes.
- Never push or merge. Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- The dev server on port 3000 is the owner's: never stop it, and never run `pnpm build` while it runs.
- Stop after each phase for the owner's go-ahead (owner rule). Phase 1 = Tasks 1–3, Phase 2 = Tasks 4–5,
  Phase 3 = Task 6.

## Review Focus

1. A stale or foreign `?tower=` id (tower deleted, or from another project): the 3D view opens at the compound view and
   does not crash. Test in Task 4.
2. A project with a map position but no towers: the map page shows the map at the site with the viewer's
   "No towers have been drawn" note. Test `parkBoundary([])` / `clipToPark` in Task 3.
3. OpenFreeMap unreachable or a style error: our model still draws, with a one-line notice and no uncaught error. Also,
   a style that lacks the expected layers must not throw. Test in Task 5 (`prepareParallelMap` on a bare style).
4. A window resize while panned and rotated keeps map and model aligned. Browser step in Task 5.
5. Live status changes reach the map: `sceneToMapFrame` and `clipToPark` keep unit ids and statuses. Test in Task 3.

---

## Phase 1 — data and maths

### Task 1: Manyata's map position

**Files:**
- Create: `supabase/seed/manyata/build_geo.py`
- Create: `supabase/seed/manyata/test_build_geo.py`
- Create (generated): `supabase/seed/office_demo_manyata_geo.sql`
- Create: `supabase/tests/office_map_position_checks.sql`

**Interfaces:**
- Consumes: `build_roads.site_frame() -> (dx, dy, w, h)`, `build_seed.LAT0`, `LON0`, `to_metres`, `load_osm`,
  `find`, `outline_of` (imported the way `test_build_roads.py` imports them).
- Produces: `projects.geo_bounds` for `manyata-tech-park` = `{west, east, south, north}`.

- [ ] **Step 1: Write the failing tests** in `test_build_geo.py`, using `test_build_roads.py`'s structure and runner
  (prints `N/N passed`):
  - `test_box_inverts_the_seed_projection`: for the first ring point of 5 buildings from `buildings.csv`, map
    `(x, y) = to_metres(pt) + (dx, dy)` through the box linearly:
    - `lon = west + x / w · (east − west)`;
    - `lat = north − y / h · (north − south)`;
    - and get back the OSM `(lat, lon)` within `1e-9`.
  - `test_corners_are_near_the_park`: `|west − 77.61601|`, `|east − 77.62444|`, `|north − 13.05355|` and
    `|south − 13.04107|` are all `< 1e-5`.
  - `test_update_targets_manyata_only`: `update_sql(corners())` contains `slug = 'manyata-tech-park'`,
    `site_plan_width = 914` and `site_plan_height = 1379`, and exactly one `update`.
  - `test_check_file_matches`: the four numbers written in `supabase/tests/office_map_position_checks.sql` equal
    `corners()` within `1e-12`.

- [ ] **Step 2: Run them.** `python -I -B supabase/seed/manyata/test_build_geo.py`
  Expected: FAIL (`build_geo` does not exist).

- [ ] **Step 3: Implement `build_geo.py`:**
  - `corners() -> dict`, with `k = cos(radians(LAT0))`:
    - `lon(x) = LON0 + (x − dx) / (111320·k)`;
    - `lat(y) = LAT0 − (y − dy) / 110540`;
    - `west = lon(0)`, `east = lon(w)`, `north = lat(0)`, `south = lat(h)`.
  - `update_sql(c) -> str`: one `update public.projects set geo_bounds = jsonb_build_object(...)`, filtered by slug,
    `kind = 'managed_office'` and the frame size.
  - `main()`: writes `supabase/seed/office_demo_manyata_geo.sql` (with a header comment saying how to regenerate)
    and prints the corners at 12 decimals.

- [ ] **Step 4: Write `office_map_position_checks.sql`:** a live-safe `DO` block.
  - Read Manyata's `geo_bounds`.
  - Assert each corner is within `1e-9` of the printed values, which are embedded as constants with a comment
    pointing at `build_geo.py`.
  - End with `raise exception 'OFFICE MAP POSITION: ALL % CHECKS PASSED'`.
  - Run `python -I -B supabase/seed/manyata/build_geo.py` first to get the values.

- [ ] **Step 5: Run the tests.** `python -I -B supabase/seed/manyata/test_build_geo.py`
  Expected: `4/4 passed`.

- [ ] **Step 6: RED on live.** Run the check SQL with `execute_sql`.
  Expected: an error that `geo_bounds` is null or missing.

- [ ] **Step 7: Apply the update on live.** Run the generated SQL with `execute_sql`, then confirm with
  `select geo_bounds from projects where slug = 'manyata-tech-park'`.
  Expected: one row with the four corners.

- [ ] **Step 8: GREEN.** Run the check again.
  Expected: `OFFICE MAP POSITION: ALL 4 CHECKS PASSED`.

- [ ] **Step 9: Commit** the four files with message `feat(office): Manyata's map position from the seed frame`.

### Task 2: The map position follows site edits (migration §1b)

**Files:**
- Create: `supabase/tests/office_map_position_follows_checks.sql`
- Create: `supabase/migrations/20261201130000_office_geo_follows_site.sql`

**Interfaces:**
- Consumes: the live definitions of `public.office_move_all(p_project, p_dx, p_dy)`,
  `public.office_set_grid(p_project, p_width_m, p_height_m)` and
  `public.office_import_site_image(p_project, p_url, p_width, p_height, p_m_per_px, p_dx, p_dy)`. Read them with
  `pg_get_functiondef` first; recreate them unchanged apart from the added call.
- Produces: `private.office_geo_follow(p_project uuid, p_s numeric, p_dx numeric, p_dy numeric, p_old_w numeric,
  p_old_h numeric, p_new_w numeric, p_new_h numeric) returns void`.

- [ ] **Step 1: Write the failing check script** (live-safe `DO` block, set up like `office_phase3_checks.sql`):
  - **Setup:** a throwaway company, owner and editor; a grid office project with a 1000 × 500 px frame at
    0.1 m/px; one building with footprint `[[100,100],[300,100],[300,400],[100,400]]`; `geo_bounds` set as postgres
    to `{west 77.0, east 77.01, south 13.0, north 13.005}`. `lnglat(px)` uses the current box and frame size.
  1. `office_move_all(p, 30, -20)`: the corner moves to `[130, 80]`, and `lnglat` after equals `lnglat` before within
     `1e-10`.
  2. `office_set_grid(p, 150, 80)`: the frame becomes 1500 × 800, the corner's pixels are unchanged, and `lnglat` is
     unchanged.
  3. `office_import_site_image(p, url, 3000, 1600, 0.05, 5, 7)`: with `f = 2` the corner goes to `[265, 167]`, and
     `lnglat` is unchanged.
  4. `office_replace_site_image(p, url2, 6000, 3200)`: the corner goes to `[530, 334]`, and `lnglat` is unchanged.
     This one passes before and after.
  5. A second project without `geo_bounds`: after `office_move_all`, `geo_bounds` is still null.
  - **End:** `raise exception 'OFFICE MAP POSITION FOLLOWS: ALL % CHECKS PASSED'`.

- [ ] **Step 2: RED on live.**
  Expected: `CHECK FAILED: move-all keeps longitude/latitude`.

- [ ] **Step 3: Write the migration:**
  - **Helper.** For a non-null `geo_bounds`, the helper sets:
    - `ax = (east − west)/p_old_w` and `ay = (north − south)/p_old_h`;
    - `west′ = west − p_dx·ax/p_s` and `east′ = west′ + p_new_w·ax/p_s`;
    - `north′ = north + p_dy·ay/p_s` and `south′ = north′ − p_new_h·ay/p_s`.

    It takes its definition style (language, volatility, `search_path`, grants) from `private.office_roads_map`.
  - **Recreated functions:** each reads the old `site_plan_width/height` before changing the frame, then calls the
    helper:
    - move-all: `s = 1`, `d = (dx, dy)`, same frame;
    - set-grid: `s = 1`, `d = 0`, the new frame;
    - import: `s = f`, `d = (dx, dy)`, `(p_width, p_height)`.
  - **Header comment:** why the box follows, and why replace-image and set-scale need nothing.

- [ ] **Step 4: Apply** with `apply_migration` (name `office_geo_follows_site`).

- [ ] **Step 5: GREEN.** Run the check script.
  Expected: `OFFICE MAP POSITION FOLLOWS: ALL 5 CHECKS PASSED`.

- [ ] **Step 6: Regression.** Re-run `supabase/tests/office_phase3_checks.sql` (expect `ALL 21 CHECKS PASSED`) and
  `supabase/tests/office_landscaping_checks.sql` (expect its own ALL-PASSED line). Re-run Task 1's check
  (expect 4/4).

- [ ] **Step 7: Commit** both files with message `feat(office): the map position follows site edits like the roads`.

### Task 3: Scene origin, map frame, park outline (pure TypeScript)

**Files:**
- Modify: `web/lib/office/scene.ts` (the `Scene` type and `buildScene`'s return values)
- Modify: `web/lib/office/scene.test.ts`
- Create: `web/lib/office/map-frame.ts`, `web/lib/office/map-frame.test.ts`
- Create: `web/lib/office/park.ts`, `web/lib/office/park.test.ts`

**Interfaces:**
- Produces:
  - `Scene.origin: Pt`: the site-metre point placed at the scene origin, i.e. the site bbox centre `[cx, cy]`, or
    `[0, 0]` for an empty site;
  - `type MapFrameInput = { geo: GeoBounds; sitePx: { w: number; h: number }; k: number; origin: Pt }`;
  - `type MapFrame = { refLat: number; toMap(p: Pt): Pt; toLngLat(p: Pt): [number, number] }`;
  - `makeMapFrame(i: MapFrameInput): MapFrame`;
  - `sceneToMapFrame(scene: Scene, frame: MapFrame): Scene`;
  - `type MapCam = { center: [number, number]; zoom: number; bearing: number; pitch: number }`;
  - `mapCamera(cam: Camera, frame: MapFrame): MapCam`;
  - `EARTH_CIRCUMFERENCE = 40075016.686`;
  - in `park.ts`: `convexHull(points: Pt[]): Pt[]`, `growConvex(poly: Pt[], margin: number): Pt[]`,
    `insideConvex(poly: Pt[], p: Pt): boolean`, `clipLineToConvex(line: Pt[], poly: Pt[]): Pt[][]`,
    `parkBoundary(towers: { ring: Pt[] }[], marginM = 30): Pt[]` and
    `clipToPark(scene: Scene, boundary: Pt[]): Scene`.
- Map metres are the even Mercator scale at the reference point, where the reference point is the scene origin's
  longitude and latitude.
  - The chain: scene metres → site px `((x + ox)/k, (y + oy)/k)` → lng/lat (linear in the box, as
    `lib/geo.ts siteToLngLat`) → `mx = (lng + 180)/360` and `my = (1 − ln(tan(π/4 + φ/2))/π)/2` → map metres
    `((mx − mx0)·C·cos φ0, (my − my0)·C·cos φ0)`.
  - `toLngLat` is the exact inverse.
  - `mapCamera`:
    - `center = toLngLat(groundUnderCentre(cam))`;
    - `zoom = log2(cam.zoom·C·cos φ0/512)`;
    - `bearing = −yaw·180/π`;
    - `pitch = 90 − elev·180/π`.

- [ ] **Step 1: Write the failing tests:**
  - **`scene.test.ts`:** `origin` equals the site bbox centre in metres, and the shifted site's bbox centre is
    `[0, 0]`.
  - **`map-frame.test.ts`** uses Manyata's box `{west 77.6160089, east 77.6244371, south 13.0410734,
    north 13.0535486}`, `sitePx {914, 1379}`, `k 1` and `origin [457, 689.5]`:
    - `toMap([0, 0])` is `[0, 0]`;
    - `toLngLat(toMap(p))` matches the box's linear mapping of `(p + origin)/k` within `1e-9` for the four frame
      corners;
    - `toMap([100, 0])[0] ≈ 100.000 ± 0.02` and `toMap([0, 100])[1] ≈ 100.706 ± 0.02` (the seed's 110 540 vs
      111 319.49);
    - `mapCamera({yaw: 0.5, elev: 0.58, zoom: 0.55, tx: 0, ty: 0}, frame)` gives `zoom ≈ 15.356 ± 0.001`,
      `bearing ≈ −28.648 ± 0.001`, `pitch ≈ 56.768 ± 0.001` and `center` equal to `toLngLat([0, 0])`;
    - `sceneToMapFrame` maps every tower ring, floor ring, unit poly, road line and tree point through `toMap`;
      leaves heights (`height`, `floorH`, `z0`, `z`), tree `r`/`h`, ids and unit statuses unchanged; and sets
      `origin` to `[0, 0]`.
  - **`park.test.ts`:**
    - the hull of the 10 × 10 square plus `(5, 5)` is the four corners, in the orientation `ensureCCW` gives;
    - `growConvex(square, 3)` puts every output point at distance `3 ± 1e-6` from the square, and the result is
      convex;
    - `parkBoundary` of two separated squares contains every tower vertex at distance `≥ 29.999` from the boundary;
    - `parkBoundary([])` is `[]`;
    - `clipLineToConvex` on the square:
      - `[[-5,5],[15,5]]` gives `[[[0,5],[10,5]]]`;
      - an outside line gives `[]`;
      - an inside line comes back unchanged;
      - a line that exits and re-enters gives two pieces;
    - `clipToPark`:
      - `site` becomes the boundary;
      - a tree at `(5,5)` is kept and one at `(20,20)` dropped;
      - roads are clipped;
      - towers, unit ids and statuses are untouched;
      - an empty scene stays empty.

- [ ] **Step 2: Run them.** `cd web && pnpm vitest run lib/office/scene.test.ts lib/office/map-frame.test.ts lib/office/park.test.ts`
  Expected: FAIL (missing modules and `origin`).

- [ ] **Step 3: Implement.**
  - `origin`: return `[cx, cy]` from the existing shift in `buildScene`.
  - `convexHull`: Andrew's monotone chain.
  - `growConvex`: offset each edge outward by `margin`, joined by arcs of about 8 steps per right angle.
  - `clipLineToConvex`: Cyrus–Beck per segment, stitching consecutive inside pieces.

- [ ] **Step 4: Run them.** Same command.
  Expected: PASS. Then run `pnpm vitest run`.
  Expected: all pass (315 + new).

- [ ] **Step 5: Type-check.** `./node_modules/.bin/tsc --noEmit`
  Expected: no output, exit 0.

- [ ] **Step 6: Commit** the six files with message `feat(office): map frame and park outline maths`. Then **stop:
  end of Phase 1**. Report to the owner and wait for the go-ahead.

---

## Phase 2 — the map page

### Task 4: Open the 3D view on a tower

**Files:**
- Modify: `web/lib/office/view-state.ts`, `web/lib/office/view-state.test.ts`
- Modify: `web/components/office/viewer/OfficeViewer.tsx` (props and the first fit in `onResize`)
- Modify: `web/app/(admin)/admin/(dash)/projects/[id]/office/page.tsx` (reads `?tower=`)

**Interfaces:**
- Produces:
  - `viewForTower(scene: Scene, towerId: string): View | null`: `selectTower(COMPOUND, id)` when the tower exists,
    else `null`;
  - `OfficeViewer` prop `initialTowerId?: string | null`;
  - the URL `/admin/projects/{id}/office?tower={towerId}`.

- [ ] **Step 1: Write the failing tests** in `view-state.test.ts`:
  - a known tower id gives `{ kind: 'tower', towerId }`;
  - an unknown id gives `null`;
  - an empty string gives `null`.
- [ ] **Step 2: Run.** `pnpm vitest run lib/office/view-state.test.ts`
  Expected: FAIL (`viewForTower` is not exported).
- [ ] **Step 3: Implement `viewForTower`.** The first fit becomes
  `(initialUnitId && viewForUnit(scene, initialUnitId)) || (initialTowerId && viewForTower(scene, initialTowerId)) || COMPOUND`.
  The page takes `searchParams: Promise<{ tower?: string }>` and passes `initialTowerId`.
- [ ] **Step 4: Run.** The same test passes, then `pnpm vitest run` and `tsc --noEmit` are both clean.
- [ ] **Step 5: Browser check** (port 3000, the existing BookSFT tab is fine):
  - `/admin/projects/{manyataId}/office?tower={a tower id}` opens framed on that tower.
  - `?tower=nope` opens the compound view.
  - There are no console errors.
- [ ] **Step 6: Commit** with message `feat(office): open the 3D view on a tower (?tower=)`.

### Task 5: The map page

**Files:**
- Modify: `web/next.config.ts` (`connect-src` += `https://tiles.openfreemap.org`, with a comment line like the
  Maptiler ones)
- Modify: `web/components/office/renderer/SvgScene.tsx` (optional `getBox?: () => GroundBox | null`, defaulting to
  `siteBox(input.scene.site)`)
- Create: `web/components/office/map/parallel-map.ts`, `web/components/office/map/parallel-map.test.ts`
- Create: `web/components/office/map/OfficeMapView.tsx`, `web/components/office/map/OfficeMapShell.tsx`
- Create: `web/app/(admin)/admin/(dash)/projects/[id]/office/map/page.tsx`
- Modify: `web/components/office/viewer/viewer.css` (`.ov-on-map` makes `.ov-root`/`.ov-stage` backgrounds
  transparent; `.ov-map` fills the stage with `pointer-events: none`; `.ov-map-credit` matches `.ov-credit`)

**Interfaces:**
- Consumes: Task 3 (`makeMapFrame`, `sceneToMapFrame`, `mapCamera`, `parkBoundary`, `clipToPark`); `useCamera`,
  `SvgScene`, `PICK_ATTR`, `fitCamera`, `ELEV`, `COMPOUND`, `useOfficeLiveStatus`.
- Produces:
  - `OFM_STYLE = 'https://tiles.openfreemap.org/styles/liberty'` and `MAP_FOV = 0.1`;
  - `type ParallelMapLike`: the minimal map surface `prepareParallelMap` uses: `getLayer`, `removeLayer`,
    `setLayerZoomRange`, `getStyle`, `getSource`, `setVerticalFieldOfView`;
  - `prepareParallelMap(map: ParallelMapLike): void`, which:
    - removes `building-3d` if present;
    - sets `building` to zoom 13–24 if present;
    - sets `calculateTileZoom = (z) => z` on every style source;
    - calls `setVerticalFieldOfView(MAP_FOV)`;
  - the route `/admin/projects/{id}/office/map`.

- [ ] **Step 1: Write the failing test** `parallel-map.test.ts`, with a fake map that records calls:
  - `building-3d` is removed;
  - `building`'s zoom range becomes `[13, 24]`;
  - each source's hook returns its first argument (`hook(15.3, 1, 2, 3, 0.1) === 15.3`);
  - the lens is set to `0.1`;
  - a style without either building layer does not throw and still sets the lens and the hooks.
- [ ] **Step 2: Run.** `pnpm vitest run components/office/map/parallel-map.test.ts`
  Expected: FAIL (no module).
- [ ] **Step 3: Implement `parallel-map.ts`**, then the rest.
  - **Page (server).** Mirrors `office/page.tsx`:
    - access: `notFound()` at rank 0, or when there's no `geo_bounds` or site plan size;
    - data: `getOfficeModel(..., { withPrivate: false })` and `buildScene`;
    - frame: `frameInput = { geo, sitePx, k: Number(model.office.site_m_per_px) || 1, origin: scene.origin }`;
    - park: `shown = clipToPark(mapScene, parkBoundary(mapScene.towers, 30))`, where
      `mapScene = sceneToMapFrame(scene, makeMapFrame(frameInput))`;
    - header bar: back to the project, "Map view · N towers", and *Open 3D view*;
    - it renders `<OfficeMapShell scene={shown} frameInput={frameInput} projectId liveProjectId />`.
  - **Shell.** `'use client'` plus `dynamic(() => import('./OfficeMapView'), { ssr: false })`.
  - **View.** In a `.ov-root.ov-on-map` stage:
    - **Layout:** a `.ov-map` div under `SvgScene`, with `getBox` = the site box grown by 3000 m each side;
    - **Map:** `new maplibregl.Map({ container, style: OFM_STYLE, interactive: false, attributionControl: false,
      maxPitch: 85, maxZoom: 24, fadeDuration: 0, ...mapCamera(initial) })`, and on `style.load`,
      `prepareParallelMap(map)` followed by a sync;
    - **Sync:** `camera.subscribe(() => { map.jumpTo(mapCamera(cam, frame)); if (map.isStyleLoaded()) map.redraw(); })`
      keeps map and SVG in the same frame;
    - **First fit:** in `onResize`, `fitCamera(compound points, ELEV.compound, yaw, vp, 0.78)` (instant);
    - **Tap:** `PICK_ATTR.tower` → `router.push(/admin/projects/{id}/office?tower={id})`;
    - **Rail:** the *Tint by availability* switch (starts off) and a hint line;
    - **Credit:** `.ov-map-credit` with links to openfreemap.org, openmaptiles.org and
      openstreetmap.org/copyright;
    - **Errors:** a `map.on('error')` before `style.load` shows "Street map unavailable — showing the model only";
    - **Cleanup:** `map.remove()` on unmount;
    - **Empty scene:** shows the same note as `OfficeViewer`.
- [ ] **Step 4: Run.** The new test passes, then `pnpm vitest run` and `tsc --noEmit` are both clean.
- [ ] **Step 5: Browser check** at `/admin/projects/{manyataId}/office/map` on port 3000. Expected:
  - the street map shows under the park;
  - roads run continuously across the park edge at the overview, at a 3 px/m close-up, at the lowest angle and at
    two bearings;
  - outside the park, flat buildings show close up and there are no 3D map buildings;
  - the credit is visible and clickable;
  - a tower click opens the 3D view on it;
  - after `resize_window` the alignment still holds;
  - a fast drag shows no lag between map and model;
  - there are no console errors except the extension's.
- [ ] **Step 6: Commit** with message `feat(office): View in Map page on a free street map`.
  Then **stop: end of Phase 2**. Report and wait for the go-ahead.

---

## Phase 3 — the button, knowledge, checks

### Task 6: Button, knowledge, notes

**Files:**
- Modify: `web/components/admin/office/OfficeManage.tsx`
- Modify: `knowledge/modules/office.md`, the page that documents `projects.geo_bounds` (find it with
  `grep -rl geo_bounds knowledge`), and the page that documents the CSP (find it with `grep -rl connect-src knowledge`)
- Create: `knowledge/decisions/office-map-parallel-camera.md`
- Modify: `CLAUDE.md` (Known Gotchas: one or two lines)

**Interfaces:**
- Consumes: the route `/admin/projects/{id}/office/map`.

- [ ] **Step 1: Add the button.** A `pj-btn pj-btn-quiet` link *View in Map* after *Open 3D view*, shown when
  `project.geo_bounds` and the site plan size are set. Otherwise show a `span` with `aria-disabled="true"` and
  the same look, dimmed, plus the micro note "Needs a map position".
- [ ] **Step 2: Update the knowledge pages.**
  - Add every new file to a page's `files:` list.
  - Explain the map page, the map frame and the park outline.
  - The decision page covers the lens, the tile hook, the north–south conversion and why the box follows edits.
  - Note that `geo_bounds` is now used by office projects and kept in step by the editor.
- [ ] **Step 3: Run** `node knowledge/check.mjs --strict`.
  Expected: `0 errors, 0 warnings`, every source file covered.
- [ ] **Step 4: Add the `CLAUDE.md` note:** the office map needs the 0.1° lens *and* `calculateTileZoom = z`, or the
  tiles go blank.
- [ ] **Step 5: Final checks.** `pnpm vitest run` (all pass) and `tsc --noEmit` (clean). In the browser, the button
  is enabled for Manyata, greyed out for Demo Office Park, and opens the map page.
- [ ] **Step 6: Commit** with message `feat(office): View in Map button; knowledge and notes`.
- [ ] **Step 7: Production CSP.** Ask the owner to stop the dev server so `pnpm build && pnpm start` can confirm the
  map loads under the CSP. Do not stop it yourself.
