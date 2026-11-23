# Phase 2 — Managed-office Model Viewer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A staff page that draws a managed-office compound as an SVG block model — orbit, zoom, click tower → floor → unit, with office-status colours — loaded with a real-data demo of Manyata Tech Park.

**Architecture:** Port of the "Compound to Unit" reference (read 23 Nov 2026): every tower is outline × floor count × floor height, projected orthographically with a yaw/elevation camera, walls culled by facing, buildings painted back to front, the selected floor flattened into a plan. Pure maths in `web/lib/office/` (Vitest), data loaded through the layered repository → service, the scene built on the server and handed to a client viewer whose SVG is drawn imperatively from pooled elements.

**Tech Stack:** Next.js 16 server components + one client viewer, plain SVG (no new dependency), Vitest, Supabase via `xplore-supabase` MCP, Python 3 (`-I`) for the seed generator.

**Spec:** `docs/managed-office/03-implementation-plan.md` (Phase 2), `02-architecture.md` (layers 2–4, data flow), `05-database-schema.md` (scale and blank grids), decisions 1–32 in `06-decisions-and-open-questions.md`; reference page https://claude.ai/artifact/PviaGrqv8kAvMxKZx69oYS; Manyata sources in `V2 (updated)\managed-office-docs\manyata-research\` (docs-findings.md, web-findings.md, osm/ovp_geom.json).

## Global Constraints

- No 3D library, no new runtime dependency; SVG only. Camera easing is hand-written `requestAnimationFrame`; `prefers-reduced-motion` turns every move into a jump (decision 28, CLAUDE.md).
- Ivory brand palette only, no dark mode (decision 17): ground `#fffaf5`, sunk `#f6efe4`, ink `#242424`, muted `#5c5c5c`, line `#ddd3c4`, accent `#098169`; massing greys from `globals.css` (`--color-mass #9aa3b1`, `--color-mass-top #b8c0cc`, `--color-mass-edge #6e7787`).
- Status colours from `web/lib/office/status.ts` only; "Notice given" = occupied red `#ef4444` with diagonal hatch, legend shows the hatch (decision 11).
- Selection is azure `#38b6ff`, never a status colour (CLAUDE.md).
- Picking uses `document.elementFromPoint`; all SVG `<text>` has `pointer-events: none`.
- Floor height default 3.2 m when a building has none; office demo uses 4.0 m.
- World axes: x right, y DOWN (same as site-plan pixels); metres = pixels × `office_projects.site_m_per_px`.
- A floor plan's pixel space maps onto its building footprint's bounding box (same rule as `web/lib/geo.ts`).
- Lease data reaches the client only on the staff page and only for rank ≥ 2 (`CAN_WRITE_RANK`); the viewer receives it as a separate optional prop, never inside the scene.
- Office code follows the layered pattern (decision 20); the browser never queries office tables.
- Demo seed: owner company "Office Demo", slug `office-demo` (decision 32); project unpublished; Manyata as of late 2026 (decision 29); whole park massed, unit detail in Elm C4, Teak G3, Cypress D4, Silver Fir L6 (decision 30); real tenant names, every lease note reads `Illustrative demo terms — not the actual lease.` (decision 31). OSM footprints carry `© OpenStreetMap contributors` (ODbL) in the seed header.
- No push to GitHub unless the owner says so in that message.

## Review Focus

1. A tower with no footprint or no floors (incomplete data once the Phase 3 editor exists) → left out of the scene, viewer does not crash. Test `skips towers without a footprint or floors` (Task 3).
2. A floor with no units, or a unit with no shape → the floor still draws and is clickable, the unit is simply absent, the floor bar is empty grey. Test `keeps empty floors and drops shapeless units` (Task 3).
3. Yaw far beyond 2π after long drags → culling, depth order and "square up to 0°" stay correct. Tests `nearestAngle takes the short way from 6.2 rad` (Task 2) and `orders by depth at yaw 2π+0.3 as at 0.3` (Task 2).
4. Escape at the compound level, and breadcrumb jumps from a unit straight to the compound → no error, selection cleared. Tests `back from compound stays at compound`, `jump to compound clears tower floor and unit` (Task 4).
5. Basement levels (negative `level`) present in data → not drawn as plates below ground and not in the floor selector. Test `ignores negative levels` (Task 3).

---

### Task 1: Geometry

**Files:**
- Create: `web/lib/office/geometry.ts`
- Test: `web/lib/office/geometry.test.ts`

**Interfaces:**
- Produces: `type Pt = [number, number]`; `signedArea(p: Pt[]): number`; `polygonArea(p: Pt[]): number`; `isCCW(p: Pt[]): boolean` (reference rule: Σ (bx−ax)(by+ay) < 0); `ensureCCW(p: Pt[]): Pt[]`; `centroid(p: Pt[]): Pt` (area centroid, falls back to vertex mean when area is 0); `bbox(p: Pt[]): { x0: number; y0: number; x1: number; y1: number }`; `scalePoly(p: Pt[], k: number): Pt[]`; `translatePoly(p: Pt[], dx: number, dy: number): Pt[]`; `splitPolygonX(p: Pt[], fractions: number[]): Pt[][]` (cuts at x = x0 + f·width using Sutherland–Hodgman against half-planes; returns pieces left to right, dropping pieces with area < 1e-9).

- [ ] **Step 1: Write the failing tests:** `polygonArea` of `[[0,0],[10,0],[10,5],[0,5]]` is 50; `isCCW([[0,0],[10,0],[10,10],[0,10]])` true and false when reversed; `ensureCCW` returns a CCW ring for either input; `centroid` of the 10×10 square is `[5,5]` and of the L `[[0,0],[20,0],[20,10],[10,10],[10,20],[0,20]]` is `[8.333…, 8.333…]` (toBeCloseTo, 3); `splitPolygonX(rect 0..100×0..50, [0.5])` gives two pieces of area 2500 each with bbox x ranges [0,50] and [50,100]; `splitPolygonX(L above, [0.25, 0.75])` pieces sum to the L's area (300) within 1e-6.
- [ ] **Step 2:** `cd web && pnpm test` → FAIL (module not found).
- [ ] **Step 3:** Implement `geometry.ts`.
- [ ] **Step 4:** `pnpm test` → pass; `pnpm typecheck` → exit 0.
- [ ] **Step 5: Commit** `feat(office): geometry helpers`.

### Task 2: Projection, massing and camera maths

**Files:**
- Create: `web/lib/office/projection.ts`, `web/lib/office/massing.ts`, `web/lib/office/camera.ts`
- Test: `web/lib/office/projection.test.ts`, `massing.test.ts`, `camera.test.ts`

**Interfaces:**
- Consumes: `Pt`, `bbox` (Task 1).
- Produces:
  - `type Camera = { yaw: number; elev: number; zoom: number; tx: number; ty: number }`; `type Viewport = { w: number; h: number }`; `project(cam: Camera, x: number, y: number, z: number): Pt` (reference formula: rx = x·cos yaw − y·sin yaw, ry = x·sin yaw + y·cos yaw; returns `[rx, ry·sin elev − z·cos elev]`); `toScreen(cam: Camera, p: Pt, vp: Viewport): Pt` = `[(p0−tx)·zoom + w/2, (p1−ty)·zoom + h/2]`.
  - `wallFacing(a: Pt, b: Pt, yaw: number): number` (normal (dy, −dx) dotted with (sin yaw, cos yaw)); `visibleWalls(ring: Pt[], yaw: number): { a: Pt; b: Pt; strong: boolean }[]` (facing > 0; strong when > 0.55·edge length — normalise by edge length so the threshold is scale-free); `depth(p: Pt, yaw: number): number` = x·sin yaw + y·cos yaw; `orderBackToFront<T>(items: T[], at: (t: T) => Pt, yaw: number): T[]` (ascending depth).
  - `ELEV = { compound: 1.02, tower: 1.06, floor: 1.495, unit: 1.535 }`; `ELEV_MIN = 0.62`, `ELEV_MAX = 1.553`, `ZOOM_MIN = 0.05`, `ZOOM_MAX = 170`; `clamp(v, lo, hi)`; `nearestAngle(target: number, from: number): number`; `easeInOutCubic(t: number): number`; `fitCamera(points: [number, number, number][], elev: number, yaw: number, vp: Viewport, pad: number): { zoom: number; tx: number; ty: number }`; `lerpCamera(a: Camera, b: Camera, t: number): Camera`.

- [ ] **Step 1: Write the failing tests:** `project` at yaw 0, elev π/2 maps (3, 4, 9) to `[3, 4]`; at elev 0 to `[3, −9]`; at yaw π/2 maps (1, 0, 0) to `[0, 1]` (toBeCloseTo); `toScreen` with cam {tx 5, ty 5, zoom 2} and vp 100×50 maps `[5,5]` to `[50,25]`. For a CCW unit square at yaw 0.3, `visibleWalls` returns exactly 2 walls; `orders by depth at yaw 2π+0.3 as at 0.3` (same order for items at (0,−10), (0,10), (10,0)); at yaw 0 the item at y −10 comes first and y +10 last. `nearestAngle takes the short way from 6.2 rad`: `nearestAngle(0, 6.2)` ≈ 2π (toBeCloseTo, 6); `easeInOutCubic` gives 0, 0.5, 1 at 0, 0.5, 1; `fitCamera` of the corners of a 10×10 square (z 0) at elev π/2, yaw 0, vp 1000×500, pad 0.5 → `{ zoom: 25, tx: 5, ty: 5 }`.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement the three files.
- [ ] **Step 4:** `pnpm test` → pass; `pnpm typecheck` → exit 0.
- [ ] **Step 5: Commit** `feat(office): projection, massing and camera maths`.

### Task 3: Scene model

**Files:**
- Modify: `web/types/office.ts` (add `OfficeModel`)
- Modify: `web/lib/office/status.ts` (add tallies)
- Create: `web/lib/office/scene.ts`
- Test: `web/lib/office/scene.test.ts`; extend `web/lib/office/status.test.ts`

**Interfaces:**
- Consumes: geometry (Task 1), `OFFICE_TO_UNIT_STATUS`, row types.
- Produces:
  - `type OfficeModel = { project: Project; office: OfficeProject; blocks: Block[]; buildings: Building[]; officeBuildings: OfficeBuilding[]; floors: Floor[]; units: Unit[]; shapes: UnitShape[]; officeUnits: OfficeUnit[] }` in `types/office.ts`.
  - `type Tally = Record<OfficeStatus, number> & { total: number }`; `floorTally(statuses: OfficeStatus[]): Tally`; `floorTint(t: Tally): string | null` (total 0 → null; no available → `OFFICE_STATUS_COLOR.occupied`; available/total < 0.34 → `.reserved`; else `.available`).
  - `type SceneUnit = { id: string; identifier: string; status: OfficeStatus; poly: Pt[]; areaSqft: number; unitType: OfficeUnitType; seatCapacity: number | null; askingRent: number | null; askingRentBasis: OfficeRentBasis | null; availableFrom: string | null; fitOut: OfficeFitOut | null }`; `type SceneFloor = { id: string; level: number; label: string; z: number; units: SceneUnit[]; tally: Tally }`; `type SceneTower = { id: string; name: string; blockName: string | null; ring: Pt[]; height: number; floorH: number; floors: SceneFloor[] }`; `type Scene = { name: string; site: Pt[]; towers: SceneTower[] }`.
  - `buildScene(m: OfficeModel): Scene` — rules: metres = px × `office.site_m_per_px`; `ring` = `ensureCCW` footprint in metres; floors with `level ≥ 0` only, sorted by level, `z = (level + 1) × floorH`, `floorH = building.floor_height_m || 3.2`, `height = (max level + 1) × floorH`; a unit's site-px polygon = bbox.x0/y0 + shape px × (bbox width / `floor.plan_width`, bbox height / `floor.plan_height`), using the primary shape for that floor; unit status = its `office_units.office_status`, else `'available'`; site = rectangle 0..`site_plan_width` × 0..`site_plan_height` px in metres, or the bbox of all rings plus 20 m when the project has no size.
- [ ] **Step 1: Write the failing tests:** `floorTally(['available','occupied','notice'])` gives available 1, occupied 1, notice 1, total 3; `floorTint` of 0 total → null, of 0/3 available → `#ef4444`, of 1/4 → `#f59e0b`, of 2/4 → `#22c55e`. Scene, with a fixture model (one tower, footprint px rectangle 0..20 × 0..10, `site_m_per_px` 2, floor height 4, floors at levels −1, 0, 1, 2 with plan 20×10, one unit on level 1 with shape `[[0,0],[10,0],[10,10],[0,10]]` and office status `notice`): ring area 800 m² and CCW; floors.length 3 with labels from `floors.label` and z 4, 8, 12; height 12; `ignores negative levels`; the level-1 unit poly is the metre rectangle 0..20 × 0..20 with status `notice`; `skips towers without a footprint or floors`; `keeps empty floors and drops shapeless units` (a level-2 unit with no shape is absent, level 2 still present with tally total 0).
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm test` → pass; `pnpm typecheck` → exit 0.
- [ ] **Step 5: Commit** `feat(office): scene model from database rows`.

### Task 4: View state

**Files:**
- Create: `web/lib/office/view-state.ts`
- Test: `web/lib/office/view-state.test.ts`

**Interfaces:**
- Produces: `type View = { kind: 'compound' } | { kind: 'tower'; towerId: string } | { kind: 'floor'; towerId: string; floorId: string } | { kind: 'unit'; towerId: string; floorId: string; unitId: string }`; `COMPOUND: View`; `back(v: View): View`; `selectTower(v: View, towerId: string): View`; `selectFloor(v: View, towerId: string, floorId: string): View`; `selectUnit(v: View, unitId: string): View` (only from floor/unit views; otherwise returns `v`); `crumbs(v: View, scene: Scene): { label: string; target: View; current: boolean }[]` (compound label = scene name, tower = tower name, floor = `Floor ${label}`, unit = identifier).
- [ ] **Step 1: Write the failing tests:** back unit → floor → tower → compound; `back from compound stays at compound`; `selectUnit` from a tower view returns the tower view unchanged; `crumbs` for a unit view has 4 items, last `current: true`; `jump to compound clears tower floor and unit` (the first crumb's target is `{ kind: 'compound' }`).
- [ ] **Step 2:** `pnpm test` → FAIL. **Step 3:** implement. **Step 4:** `pnpm test` → pass.
- [ ] **Step 5: Commit** `feat(office): viewer navigation state`.

### Task 5: Loading the model (layered)

**Files:**
- Create: `web/server/office/repositories/office-model.repository.ts`, `web/server/office/services/office-model.service.ts`
- Test: `web/server/office/services/office-model.service.test.ts`

**Interfaces:**
- Consumes: `OfficeModel` (Task 3), `OfficeLease`.
- Produces: `type OfficeModelRepository = { loadModel(projectId: string): Promise<OfficeModel | null>; listLeases(projectId: string): Promise<OfficeLease[]> }`; `officeModelRepository(db: SupabaseClient<Database>): OfficeModelRepository` (by project: projects, office_projects, blocks, buildings, office_buildings, floors, units, office_units; `unit_shapes` by `unit_id in (…)` in chunks of 200 — never company-wide); `type UnitPrivate = { clients: string[]; seatsOccupied: number }`; `getOfficeModel(repo, projectId: string, opts: { withPrivate: boolean; today?: string }): Promise<{ model: OfficeModel; privateByUnit: Record<string, UnitPrivate> | null } | null>` (current lease = same rule as the seat trigger; `today` defaults to the current date, ISO).
- [ ] **Step 1: Write the failing tests** (fake repo): `withPrivate: false` never calls `listLeases` and returns `privateByUnit: null`; with leases on unit u1 of seats 6 (start 2025-01-01, no end), 4 (start null), 9 (end 2025-12-31) and today `2026-11-23`, `privateByUnit.u1` = `{ clients: [the two current names], seatsOccupied: 10 }`; a missing project returns null.
- [ ] **Step 2:** `pnpm test` → FAIL. **Step 3:** implement. **Step 4:** `pnpm test` → pass; `pnpm typecheck` → exit 0.
- [ ] **Step 5: Commit** `feat(office): load an office model through repository and service`.

### Task 6: Renderer

**Files:**
- Create: `web/components/office/renderer/types.ts`, `web/components/office/renderer/svg-renderer.ts`, `web/components/office/renderer/use-camera.ts`, `web/components/office/renderer/SvgScene.tsx`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces:
  - `types.ts`: `type RenderInput = { scene: Scene; camera: Camera; view: View; planMix: number; tint: boolean; hoverFloorId: string | null }`; data attributes on pickable paths: `data-tower`, `data-floor`, `data-unit`.
  - `class SvgRenderer { constructor(svg: SVGSVGElement); resize(vp: Viewport): void; render(input: RenderInput): void }` — layer groups ground / mass / units / tags created once; one pooled path list per layer reused every frame (reference `take/reset/trim`); per tower back-to-front: culled walls batched into two paths (strong `--color-mass`, weak 12% darker), plates bottom→top (`--color-mass-top` for roof, plate fill `#c3c9d2`, edge `--color-mass-edge`), selected floor filled azure; tint mode fills plates with `floorTint`; non-focused towers at 0.34 opacity in tower/floor views; in plan mode (planMix > 0.55) only the focused tower; unit fills at 0.34 opacity (0.5 selected) with status stroke, selected stroke azure 2.2; `notice` units use `url(#ov-hatch)` (a `<pattern>` of red diagonal lines over red at 0.34, created once in `<defs>`); tower labels in compound view, unit identifiers in plan view (font size clamp 9–16).
  - `useCamera(opts: { initial: Camera; onFrame: (cam: Camera, mix: number) => void }): { camRef; goTo(target: Partial<Camera> & { mix: number }, durMs?: number): void; bind(el: HTMLElement): () => void }` — drag orbits (yaw += dx·0.005 unbounded, elev += dy·0.004 clamped), wheel zoom ×1.0016^(−deltaY), two-finger pinch zoom, taps (< 6 px movement) reported through `onTap(clientX, clientY)`; `goTo` eases with `easeInOutCubic` over `durMs` (default 780), instant when reduced motion.
  - `SvgScene({ input, onTap })` — client component owning the `<svg>`, a `ResizeObserver`, and the renderer instance.
- [ ] **Step 1:** Implement the four files (verified visually in Task 9; no DOM test harness exists — ledger it).
- [ ] **Step 2:** `pnpm typecheck` → exit 0; `pnpm test` → pass.
- [ ] **Step 3: Commit** `feat(office): SVG renderer and camera`.

### Task 7: Viewer chrome

**Files:**
- Create: `web/components/office/viewer/OfficeViewer.tsx`, `Breadcrumb.tsx`, `FloorSelector.tsx`, `UnitCard.tsx`, `Legend.tsx`, `viewer.css`

**Interfaces:**
- Consumes: Tasks 3, 4, 6.
- Produces: `OfficeViewer({ scene: Scene; privateByUnit?: Record<string, UnitPrivate> | null; className?: string })` — client component; holds `View`, tint flag and hover floor; maps taps through `elementFromPoint` data attributes (compound: tower → tower view; tower view: plate of the focused tower → floor, other tower → that tower; floor/unit view: unit → unit view); every view change calls `goTo` with `fitCamera` targets as in the reference (`showFloor`/`showUnit` square yaw to `nearestAngle(0, yaw)`, mix 1; compound/tower mix 0); Escape calls `back`. Chrome positions as the reference (crumb top-left, floor selector right with per-floor stacked status bar ordered available, reserved, occupied, notice, blocked; unit card bottom-right; legend bottom-centre with the notice hatch swatch; tint toggle bottom-left). Unit card shows identifier, status dot + `OFFICE_STATUS_LABEL`, type, area sqft (en-IN), seats, fit-out, asking rent `₹{n}/sq ft/month` or `/seat/month`, available-from; when `privateByUnit` has the unit, a "Staff only" section with clients and `seats occupied / capacity`. `viewer.css` scopes everything under `.ov-root` with the Global Constraints palette; mobile rules from the reference (`max-width: 720px`).
- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `pnpm typecheck` → exit 0; `pnpm test` → pass.
- [ ] **Step 3: Commit** `feat(office): office viewer with breadcrumb, floors, unit card and legend`.

### Task 8: Manyata demo seed

**Files:**
- Create: `supabase/seed/manyata/buildings.csv`, `supabase/seed/manyata/availability.csv`, `supabase/seed/manyata/osm_buildings.json` (copy of `manyata-research/osm/ovp_geom.json`), `supabase/seed/manyata/build_seed.py`, `supabase/seed/office_demo_manyata.sql` (generated)

**Interfaces:**
- Produces (database, via the seed): company `office-demo` "Office Demo"; project "Manyata Tech Park" slug `manyata-tech-park`, kind `managed_office`, draft, `identifier_pattern '{number}'`, map view off, lat 13.0481 lng 77.6199; `office_projects.site_m_per_px = 1`; blocks = parcels named `Parcel C`, `Parcel D`, … from the block letter (NXT + hotels → `Front Parcel`, MFAR → `MFAR`); one tower per modelled building, `floor_height_m 4.0`, footprint = OSM outline converted to local metres (equirectangular about the park centre, x east, y south) then shifted so the minimum is 40 m; floors G..top (`kind 'office'`, label `G`, `1`, …, plan size = footprint bbox); units: one `whole_floor` unit per floor, except the four detailed towers (Elm C4: 2 wings per floor via `splitPolygonX [0.5]`; Teak G3: 2 halves; Cypress D4: 3 parts `[1/3, 2/3]`; Silver Fir L6: 2 parts `[0.58]`), `number = '{block code}-{level 2 digits}{unit 2 digits}'` (e.g. `G3-0301`), `area_sqft` = floor plate × piece share; `office_units` with `seat_capacity = round(area/100)`, asking rent ₹125/sq ft/month (MFAR ₹130) on available units; statuses: listed in `availability.csv` → `available` (with `available_from`, `fit_out` warm_shell or as recorded); Eucalyptus H1 and Silver Fir L6 level 10 → `blocked` until 2026-12-31; every other floor `occupied` with a lease to that building's tenant (real names from web-findings / docs-findings; buildings with no known tenant use a park occupier from the same sources), every 9th occupied unit `notice`, every 13th available unit `reserved`; leases: seats = capacity, start = building year Jan 1 (or 2025-01-01 for 2025+ buildings), end start + 9 years, lock-in start + 3 years, rent basis `per_sqft_month`, rent ₹107, deposit = rent × area × 12, notes exactly `Illustrative demo terms — not the actual lease.`
- `build_seed.py` writes ONE SQL file: header (sources, ODbL attribution, "safe to re-run": deletes the `manyata-tech-park` project of `office-demo` first), a `jsonb` payload, and set-based inserts (`jsonb_to_recordset`) — target ≤ 150 KB so it can be applied with `execute_sql`; it also prints the expected counts (towers, floors, units, leases, per-status units).
- [ ] **Step 1:** Curate `buildings.csv` (code, name, parcel, osm_name, osm_ref, floors_above_ground_incl_G, floor_plate_sqft, year, split, tenant) and `availability.csv` (code, level, area_sqft, fit_out, available_from) from the research files; buildings without an OSM outline are listed with `osm_name` blank and skipped by the script (ledger each one).
- [ ] **Step 2:** Run `python -I supabase/seed/manyata/build_seed.py`; Expected: SQL written, counts printed, size ≤ 150 KB.
- [ ] **Step 3:** Apply the SQL on live with `execute_sql`; then run a check query returning towers, floors, units, units without shape, units without `office_units`, leases, and `units.status` vs mapped office status mismatches. Expected: counts equal the printed ones; the three "without/mismatch" numbers are 0.
- [ ] **Step 4: Commit** `feat(office): Manyata Tech Park demo seed`.

### Task 9: Staff model page and browser check

**Files:**
- Create: `web/app/(admin)/admin/(dash)/projects/[id]/office/page.tsx`
- Modify: `web/components/admin/office/OfficeManage.tsx` (an "Open 3D view" link to `/admin/projects/{id}/office`)

**Interfaces:**
- Consumes: `getOfficeModel` (Task 5), `buildScene` (Task 3), `OfficeViewer` (Task 7), `requireMember`, `projectRank`, `CAN_WRITE_RANK`.
- Produces: page — `requireMember()`; project must exist and be `managed_office` else `notFound()`; rank 0 → `notFound()`; `withPrivate = rank >= CAN_WRITE_RANK`; renders `OfficeViewer` filling the dashboard content area (`h-full`), `export const dynamic = 'force-dynamic'`.
- [ ] **Step 1:** Implement the page and the link; `pnpm typecheck` → exit 0; `pnpm test` → pass; `pnpm build` → succeeds, public routes still `●`.
- [ ] **Step 2: Browser check** (Chrome extension, signed-in staff session, `pnpm dev`): open the Manyata office view; record a GIF `phase2_office_viewer.gif`. Expected, each seen on screen: towers drawn with correct overlap at four yaw angles roughly 90° apart; drag orbits, wheel zooms; click tower → tower view with floor selector; click floor → flattened plan with coloured units; click unit → unit card (staff section visible); Escape steps back one level each press; breadcrumb jumps work; tint toggle colours plates; Teak or Elm shows split units and the legend's hatch matches a notice unit; ivory palette, no dark surfaces. Pinch zoom and the phone layout cannot be exercised from the extension → ledger and hand to the owner.
- [ ] **Step 3: Commit** `feat(office): staff 3D model view`.

### Task 10: Knowledge base and docs

**Files:**
- Modify: `knowledge/modules/office.md` (renderer, viewer, scene, staff page, seed), `knowledge/flows/` (new `office-model-view.md`), `knowledge/INDEX.md`, `docs/managed-office/03-implementation-plan.md` (tick Phase 2), `docs/managed-office/README.md`; copy docs to `../managed-office-docs/`.
- [ ] **Step 1:** Update the files.
- [ ] **Step 2:** `node knowledge/check.mjs --strict` → 0 errors, 0 warnings, all source files covered; `cd web && pnpm test` → pass.
- [ ] **Step 3: Commit** `docs(office): knowledge base and plan for Phase 2`; report to the owner and stop.
