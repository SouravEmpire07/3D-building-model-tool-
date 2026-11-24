# Phase 3 — Managed-office Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A full-screen staff workspace where an editor sets up a compound's site, groups towers into buildings, draws tower outlines (presets or tracing), generates floors with per-range outline and height overrides and floor plans — and the 3D viewer draws each floor at its own shape and height.

**Architecture:** Every multi-row write is one `SECURITY INVOKER` database function (RLS still decides who may write), called through the layered repository → service → action chain. Pure maths (outline presets and checks, pad view maths, the editor's tool state machine, floor slabs) lives in `web/lib/office/` under Vitest. The pad is a new imperative-free React SVG in site pixels with its own pan/zoom; the scene and renderer move from one extrusion per tower to one slab per run of identical floors.

**Tech Stack:** Next.js 16 (server page + client workspace), plain SVG, Vitest, Supabase Postgres via `xplore-supabase` MCP (`apply_migration`, `execute_sql`), Chrome extension for the browser check.

**Spec:** `docs/superpowers/specs/2026-11-24-phase-3-editor-design.md` (approved 24 Nov 2026; decisions D1–D15). Background: `docs/managed-office/02-architecture.md` §5, `05-database-schema.md` "Scale and blank grids", decisions 20, 24–26 in `06-decisions-and-open-questions.md`.

## Global Constraints

- No new dependency; no animation library on admin pages; selection colour azure `#38b6ff`; ivory `pj-*` admin styling (`components/admin/project/project.css`).
- Layered code (decision 20): screen → `'use server'` action → service → repository; Supabase only in repository files, on `createServerClient()` (request client, RLS applies). Never the service-role key.
- Edit needs rank ≥ 2 (`CAN_WRITE_RANK`); rank 1 sees the workspace read-only; rank 0 or non-`managed_office` → `notFound()`.
- Coordinates: site pixels, origin top-left, y down, no flips. Metres = px × `office_projects.site_m_per_px`. A floor plan's pixel space maps onto the bounding box of THAT floor's effective outline (own `floors.outline`, else `buildings.footprint`).
- Blank floor plan size: `ceil(bbox metres × 10)` px per side (10 px per metre). With an image: the image's natural size (`lib/image-dims.ts`).
- Uploads: `FileUpload` + `BUCKETS.sitePlans` / `BUCKETS.floorPlans`, paths `projectPath(companyId, projectId, fixedName('site-plan', file))` / `floorPath(companyId, projectId, floorId, fixedName('plan', file))`, cache-bust on (default).
- Database refusals raise `P0001` with messages starting `OFFICE:` — exactly `OFFICE:has_units`, `OFFICE:aspect`, `OFFICE:needs_import`, `OFFICE:has_image`, `OFFICE:bad_outline`, `OFFICE:bad_range`. Services turn them into sentences; nothing else parses them.
- Migrations straight to live; checks in one DO block that always raises at the end so nothing is kept (decision 24). The Manyata demo (`manyata-tech-park`, company `office-demo`) is never edited by any check.
- Editor is desktop-only (decision); viewer behaviour on the demo must be unchanged.
- No push to GitHub unless the owner says so in that message.

## Review Focus

1. An outline that crosses itself, has under 3 corners, or zero area (a mis-click while tracing) → refused before saving with a sentence, nothing written. Test `refuses a self-crossing outline` (Task 6) and SQL check `bad outline refused` (Task 2).
2. Lowering the floor count, deleting a tower, or deleting floors where a removed floor has units → refused, nothing changes. SQL checks `floor count cut refused with units`, `tower delete refused with units` (Task 2).
3. Replacing the site image with a differently proportioned one, or uploading a first image over a grid compound that already has towers through the plain replace path → refused with `OFFICE:aspect` / `OFFICE:needs_import`. SQL checks (Task 1) and service test `explains a refused image` (Task 6).
4. A floor range typed backwards (12 → 3) or reaching past the tower's floors → normalised (swapped) or refused with `OFFICE:bad_range`. Service test `swaps a backwards range` (Task 6), SQL check `range past top refused` (Task 2).
5. The Manyata demo, which has no overrides, renders exactly as before → `buildScene` gives the same rings and `z` values as Phase 2. Test `leaves a tower without overrides as one slab at the old heights` (Task 4).

---

### Task 1: Migration A — columns and site functions

**Files:**
- Create: `supabase/migrations/20261124120000_office_editor_site.sql`
- Create: `supabase/tests/office_phase3_checks.sql` (site section)
- Modify: `web/types/office.ts` (`OfficeProject.site_scale_calibrated: boolean`; `OfficeFloor.floor_height_m: number | null`), `web/types/db.ts` (`Database.public.Functions` entries for every function below)

**Interfaces:**
- Produces (all `language plpgsql security invoker set search_path to 'public','private','pg_temp'`, `revoke all … from public, anon, authenticated; grant execute … to authenticated, service_role`, like `office_create_project`):
  - columns `office_floors.floor_height_m numeric null check (floor_height_m > 0)`, `office_projects.site_scale_calibrated boolean not null default false`.
  - `private.office_refit_plan(p_floor uuid) returns void` — no-op when the floor has a plan image; else new dims = `ceil(effective-outline bbox × site_m_per_px × 10)` (min 1); unit_shapes on that floor scaled x by new_w/old_w, y by new_h/old_h (rounded to 0.1); then sets `plan_width/plan_height`. When old dims are null, just sets them.
  - `public.office_set_grid(p_project uuid, p_width_m numeric, p_height_m numeric) returns void` — `OFFICE:has_image` if the project has `site_plan_image_url`; sets `site_plan_width/height = ceil(m / site_m_per_px)`, calibrated true.
  - `public.office_set_scale(p_project uuid, p_m_per_px numeric) returns void` — pixels unchanged; sets scale, calibrated true; refits every floor of the project.
  - `public.office_replace_site_image(p_project uuid, p_url text, p_width int, p_height int) returns void` — no current image and no towers: store url + dims, calibrated false. No current image but towers: `OFFICE:needs_import`. Current image: `OFFICE:aspect` unless `abs(p_width/p_height − old_w/old_h) / (old_w/old_h) ≤ 0.01`; scales every footprint and floor outline x by p_width/old_w, y by p_height/old_h; `site_m_per_px := old_k × old_w / p_width`; plan dims untouched (metres unchanged).
  - `public.office_import_site_image(p_project uuid, p_url text, p_width int, p_height int, p_m_per_px numeric, p_dx numeric, p_dy numeric) returns void` — D12: every footprint/outline point becomes `p × old_k / p_m_per_px + (p_dx, p_dy)`; stores url, dims, scale, calibrated true.
  - `public.office_move_all(p_project uuid, p_dx numeric, p_dy numeric) returns void` — translates every footprint and floor outline.

- [ ] **Step 1: Write the failing checks** in `office_phase3_checks.sql`, copying the setup style of `office_phase1_checks.sql` (fresh company `zz-office-p3`, owner/editor/viewer users, identity switched via `set_config('role')` + `request.jwt.claims`, final `raise exception 'OFFICE PHASE 3: ALL <n> CHECKS PASSED'`). Site checks: `grid sets size from metres` (100 × 50 m at 0.1 → 1000 × 500 px, calibrated true); `scale keeps pixels` (footprint unchanged after `office_set_scale(…, 0.2)`); `replace rescales outlines` (1000 × 500 → 2000 × 1000: footprint point (100,100) → (200,200), scale 0.1 → 0.05); `aspect refused` (2000 × 900 → error text starts `OFFICE:aspect`); `needs import` (grid project with a tower, replace → `OFFICE:needs_import`); `import keeps metres` (grid 1 m/px tower point (10,20), import at 0.5 m/px with dx 5, dy 0 → (25,40)); `move all` (dx 3, dy −2); `viewer cannot set scale` (as viewer → no row changed or permission error).
- [ ] **Step 2:** Run the file with `execute_sql` → fails (functions do not exist).
- [ ] **Step 3:** Write the migration; apply with `apply_migration` (name `office_editor_site`); add the TS types.
- [ ] **Step 4:** Re-run checks → `OFFICE PHASE 3: ALL … CHECKS PASSED`; `cd web && pnpm typecheck` → exit 0; `get_advisors` (security) shows no new warning for these functions.
- [ ] **Step 5: Commit** `feat(office): editor site functions and columns`.

### Task 2: Migration B — tower and floor functions

**Files:**
- Create: `supabase/migrations/20261124121000_office_editor_towers.sql`
- Modify: `supabase/tests/office_phase3_checks.sql` (tower section), `web/types/db.ts`

**Interfaces:**
- Consumes: `private.office_refit_plan` (Task 1).
- Produces (same function conventions as Task 1):
  - `public.office_create_tower(p_project uuid, p_block uuid, p_name text, p_kind building_kind, p_footprint jsonb, p_floor_height_m numeric, p_basements int, p_above int) returns uuid` — `OFFICE:bad_outline` if `jsonb_array_length(p_footprint) < 3`; inserts `buildings` (display_order = max+1), `office_buildings`, floors levels `−p_basements … p_above−1` labelled `B<n>` / `G` / `<n>`, kind `office` (`amenity` when p_kind = 'amenity'), one `office_floors` row each, then refits every floor.
  - `public.office_update_tower(p_building uuid, p_name text, p_block uuid, p_kind building_kind, p_footprint jsonb, p_floor_height_m numeric) returns void` — same outline rule; refits floors whose `outline` is null.
  - `public.office_set_floor_count(p_building uuid, p_basements int, p_above int) returns void` — adds missing levels (as create); removing levels that have any `units` row → `OFFICE:has_units`, else deletes them.
  - `public.office_delete_tower(p_building uuid) returns void` — `OFFICE:has_units` if any unit; else deletes the building (cascades floors and office rows).
  - `public.office_apply_floor_range(p_building uuid, p_from int, p_to int, p_outline jsonb, p_clear_outline boolean, p_height numeric, p_clear_height boolean) returns int` — `OFFICE:bad_range` unless every level in `p_from..p_to` exists on the tower; `p_outline` non-null sets `floors.outline` (≥ 3 points else `OFFICE:bad_outline`), `p_clear_outline` sets it null; same for `office_floors.floor_height_m`; refits the changed floors; returns floors changed.
  - `public.office_set_floor_plan(p_floor uuid, p_url text, p_width int, p_height int) returns void` — url non-null: unit shapes scaled to the new dims (as residential `setPlanDims`), stores url + dims; url null: clears the image, then `office_refit_plan`.

- [ ] **Step 1: Write the failing checks:** `create tower makes floors` (B1 + 9 above → 10 floors, labels `B1,G,1…8`, 10 office_floors, plan dims of a 20 × 30 m footprint at 0.1 m/px = 200 × 300); `bad outline refused`; `floor count cut refused with units` (unit inserted directly on level 8, cut to 8 above → `OFFICE:has_units`, still 10 floors); `floor count grows`; `tower delete refused with units`; `range sets podium` (levels 0–2 height 5, 3–8 outline 10 × 10 m → those floors have the outline and plan 100 × 100); `range past top refused`; `outline change rescales units on a floor without image` (unit shape (100,150) on a 200 × 300 plan → (50,50) when the floor's outline becomes 10 × 10 m); `floor plan image keeps units registered` (set 400 × 600 image → shape doubles); `viewer cannot create tower`.
- [ ] **Step 2:** Run → fails.
- [ ] **Step 3:** Write and apply the migration (`office_editor_towers`); add TS types.
- [ ] **Step 4:** Checks → all pass (site + tower); typecheck; advisors clean.
- [ ] **Step 5: Commit** `feat(office): editor tower and floor functions`.

### Task 3: Outline maths

**Files:**
- Create: `web/lib/office/outline.ts`, Test: `web/lib/office/outline.test.ts`

**Interfaces:**
- Consumes: `Pt`, `polygonArea`, `bbox`, `centroid` (`geometry.ts`).
- Produces: `rectangle(w: number, d: number, angleDeg: number, at: Pt): Pt[]` (metres, centred on `at`); `lShape(w: number, d: number, armW: number, armD: number, angleDeg: number, at: Pt): Pt[]` (the arm of width `armW` runs the full depth on the left; the foot of depth `armD` runs the full width at the bottom, before rotation; centred on its bbox centre); `rotatePoly(p: Pt[], angleDeg: number, about: Pt): Pt[]`; `toPx(p: Pt[], mPerPx: number): Pt[]`; `toMetres(p: Pt[], mPerPx: number): Pt[]`; `selfIntersects(p: Pt[]): boolean` (any two non-adjacent edges cross); `outlineProblem(p: Pt[]): string | null` (`'Draw at least three corners.'`, `'The outline crosses itself.'`, `'The outline has no area.'`, else null); `scaleFromTwoPoints(a: Pt, b: Pt, metres: number): number` (m per px; throws on zero distance); `insertCorner(p: Pt[], edgeIndex: number, at: Pt): Pt[]`; `removeCorner(p: Pt[], i: number): Pt[]` (refuses below 3 by returning `p`); `nearestEdge(p: Pt[], at: Pt): { index: number; dist: number }`.

- [ ] **Step 1: Failing tests:** `rectangle(20, 30, 0, [0,0])` area 600 and bbox 20 × 30; at 30° area still 600 (toBeCloseTo 6); `lShape(20, 30, 8, 10, 0, …)` area 20·10 + 8·20 = 360; `toPx(rectangle(20,30,0,[0,0]), 0.1)` bbox 200 × 300; bow-tie `[[0,0],[10,10],[10,0],[0,10]]` self-intersects, a square does not; `outlineProblem` returns each message for 2 points, the bow-tie, three collinear points; `scaleFromTwoPoints([0,0],[300,400], 50)` = 0.1; `insertCorner` on a square's edge 0 adds the point at index 1; `removeCorner` on a triangle returns it unchanged.
- [ ] **Step 2:** `cd web && pnpm test` → FAIL (module not found).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm test` → pass; `pnpm typecheck` → 0.
- [ ] **Step 5: Commit** `feat(office): outline presets and checks`.

### Task 4: Scene and loader — per-floor outlines and heights

**Files:**
- Create: `web/lib/office/slabs.ts`, Test: `web/lib/office/slabs.test.ts`
- Modify: `web/types/office.ts` (`OfficeModel.officeFloors: OfficeFloor[]`), `web/server/office/repositories/office-model.repository.ts` (+ `office_floors` paged read ordered by `floor_id`), its test (`office_floors: 'floor_id'` in `UNIQUE_LAST`), `web/lib/office/scene.ts`, `web/lib/office/scene.test.ts`

**Interfaces:**
- Produces: `SceneFloor` gains `ring: Pt[]` (its effective outline, metres, CCW, centred like everything else) and `z0: number` (bottom); `z` stays the top. `SceneTower.ring` stays the base outline; `height` = top of the highest floor; `floorH` stays the tower default. Heights: floor levels ≥ 0 sorted, `z0` of the first = 0, each `z = z0 + (office_floors.floor_height_m ?? tower floorH)`. Units map onto their floor's own ring bbox.
- Produces: `type Slab = { ring: Pt[]; z0: number; z1: number; floorIds: string[] }`; `slabsOf(t: SceneTower): Slab[]` — consecutive floors whose rings are identical (same points, ±1e-6) merge into one slab.

- [ ] **Step 1: Failing tests:** `leaves a tower without overrides as one slab at the old heights` (3 floors, floorH 4 → z 4, 8, 12, `slabsOf` length 1, z0 0 z1 12); `stacks own floor heights` (G and 1 at 5 m, 2 default 4 → z 5, 10, 14); `uses a floor's own outline` (level 2 outline 10 × 10 m → that floor's ring bbox 10 × 10, `slabsOf` length 2); `maps units onto their floor's own outline` (unit spanning the full plan of the 10 × 10 floor → unit bbox equals that ring's bbox); repository test gains `office_floors`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement (loader reads `office_floors`; `buildScene` uses a `Map` floor_id → OfficeFloor).
- [ ] **Step 4:** `pnpm test` → all pass (the Phase 2 scene tests unchanged); typecheck 0.
- [ ] **Step 5: Commit** `feat(office): per-floor outlines and heights in the scene`.

### Task 5: Renderer and viewer draw slabs

**Files:**
- Modify: `web/components/office/renderer/svg-renderer.ts`, `web/components/office/viewer/OfficeViewer.tsx`

**Interfaces:**
- Consumes: `slabsOf`, `SceneFloor.ring`, `SceneFloor.z0` (Task 4).
- Produces: walls drawn per slab (`visibleWalls(slab.ring, yaw)` from `z0` to `z1`, slabs bottom to top inside each tower, towers still back to front); floor plates drawn on each floor's own ring at `z`; the flattened plan uses the selected floor's ring; camera fit points (`OfficeViewer`) use floor rings and `z0/z`. No behaviour change for a single-slab tower.

- [ ] **Step 1:** No DOM test environment (Phase 2 ruling, Task 6): the slab logic is covered by Task 4's tests; this task is checked in the browser (Task 10). Record that ruling in the ledger.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** `pnpm test`, `pnpm typecheck` → pass.
- [ ] **Step 4: Commit** `feat(office): draw towers as floor slabs`.

### Task 6: Editor server code (layered)

**Files:**
- Create: `web/server/office/repositories/office-editor.repository.ts`, `web/server/office/services/office-editor.service.ts`, `web/server/office/services/office-editor.service.test.ts`, `web/server/office/actions/office-editor.actions.ts`

**Interfaces:**
- Consumes: Task 1–2 functions; `outlineProblem`, `toPx` (Task 3); `RepoError`, `isRepoError` (`office-projects.repository.ts`); `ActionResult` (`types/office.ts`).
- Produces — repository `officeEditorRepository(db)` with one method per database function (same names in camelCase: `setGrid`, `setScale`, `replaceSiteImage`, `importSiteImage`, `moveAll`, `createTower`, `updateTower`, `setFloorCount`, `deleteTower`, `applyFloorRange`, `setFloorPlan`) plus single-row writes `createBlock(projectId, name)`, `renameBlock(blockId, name)`, `deleteBlock(blockId)`, `reorderBlocks(ids: string[])`, `setFloorLabel(floorId, label)`, `saveBlockDetails / saveTowerDetails / saveFloorDetails(id, fields)` (placeholder fields of `office_blocks` / `office_buildings` / `office_floors`, decision 26). Each returns `void | RepoError` or `{ id } | RepoError`.
- Produces — service functions taking `(repo, input)` and returning `ActionResult<T>`, one per repository method. Inputs carry outlines in **site pixels** (`Pt[]`) and numbers as `number`. Rules: outlines checked with `outlineProblem` before any call; floor counts integers, basements 0–10, above 1–200; heights 2–12 m; grid 10–5000 m per side; scale > 0; a backwards range is swapped; names trimmed, non-empty, ≤ 80 chars; `readable(err)` maps `OFFICE:has_units` → `'Some of those floors have units. Remove the units first.'`, `OFFICE:aspect` → `'This image has different proportions from the current site plan, so the outlines cannot follow it. Use an image of the same area.'`, `OFFICE:needs_import` → `'Towers are already drawn on the grid. Use "Bring in a site plan" to line them up with it.'`, `OFFICE:has_image` → `'This compound uses a site plan image; its size comes from the image.'`, `OFFICE:bad_outline` / `OFFICE:bad_range` → the outline / range sentences, RLS (`42501` or `/row-level security/i`) → `'Your role cannot edit this project.'`.
- Produces — actions `'use server'`, one per service function (`<name>Action`), each: `createServerClient()`, `auth.getUser()` (none → `'Sign in again.'`), then the service; on success `revalidatePath('/admin/projects/' + projectId + '/office', 'layout')`.

- [ ] **Step 1: Failing tests** (fake repo recording calls): `refuses a self-crossing outline` (createTower with the bow-tie → `ok:false`, error `'The outline crosses itself.'`, repo not called); `swaps a backwards range` (12 → 3 calls repo with 3, 12); `explains a refused image` (repo returns `{ code: 'P0001', message: 'OFFICE:aspect' }` → the aspect sentence); `explains units in the way` (`OFFICE:has_units`); `refuses a zero-height floor`; `passes a valid tower through` (20 × 30 m rectangle at 0.1 m/px → repo gets a footprint of bbox 200 × 300).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement repository, service, actions.
- [ ] **Step 4:** `pnpm test`, `pnpm typecheck` → pass.
- [ ] **Step 5: Commit** `feat(office): editor actions, services and repository`.

### Task 7: Pad maths and tool state

**Files:**
- Create: `web/lib/office/pad.ts`, `web/lib/office/pad.test.ts`, `web/lib/office/editor-state.ts`, `web/lib/office/editor-state.test.ts`

**Interfaces:**
- Produces (`pad.ts`): `type PadView = { cx: number; cy: number; scale: number }` (site px at the pad centre, screen px per site px); `fitView(w: number, h: number, vw: number, vh: number): PadView` (whole site with 5% margin); `toSite(v: PadView, vw: number, vh: number, sx: number, sy: number): Pt`; `toScreen(v: PadView, vw: number, vh: number, p: Pt): Pt`; `zoomAt(v: PadView, factor: number, at: Pt /* site px */): PadView` (keeps `at` fixed on screen; scale clamped to [fit/4, fit×40] via an extra `limits` arg `{ min: number; max: number }`); `panBy(v: PadView, dxScreen: number, dyScreen: number): PadView`.
- Produces (`editor-state.ts`): `type Tool = 'select' | 'rectangle' | 'lshape' | 'trace' | 'moveAll' | 'scale'`; `type EditorState = { tool: Tool; draft: Pt[]; scalePoints: Pt[]; moveFrom: Pt | null }`; `initialEditor(): EditorState`; `reduce(s: EditorState, e: EditorEvent): EditorState` where `type EditorEvent` is the union of `{ type: 'tool'; tool }`, `{ type: 'click'; at: Pt; nearFirst: boolean }`, `{ type: 'enter' }`, `{ type: 'backspace' }`, `{ type: 'escape' }`; `closedOutline(s): Pt[] | null` (the traced outline once closed). Trace: clicks append; a click with `nearFirst` and ≥ 3 points, or `enter` with ≥ 3, closes; backspace drops the last point; escape clears the draft and returns to `select`. Scale: two clicks fill `scalePoints`, a third restarts. Switching tool clears drafts.

- [ ] **Step 1: Failing tests:** `fitView` of a 1000 × 500 site in a 1100 × 550 pad gives scale 1/1.05 ±1e-9 and centre (500, 250); `toSite(toScreen(p)) == p`; `zoomAt` keeps the anchor's screen position; trace closes on near-first click after 3 points and not after 2; backspace and escape behave as above; scale tool restarts on the third click.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests and typecheck pass.
- [ ] **Step 5: Commit** `feat(office): pad view maths and editor tool state`.

### Task 8: Workspace page, pad and site setup

**Files:**
- Create: `web/app/(admin)/admin/(dash)/projects/[id]/office/edit/page.tsx`, `web/components/admin/office/editor/OfficeEditor.tsx`, `ShapePad.tsx`, `Toolbar.tsx`, `SiteSetup.tsx`, `editor.css`
- Modify: `web/components/admin/office/OfficeManage.tsx` (steps 1–4 link to `/admin/projects/{id}/office/edit`; step 5 stays "Coming in Phase 4"; an "Open editor" `pj-btn` beside "Open 3D view")

**Interfaces:**
- Consumes: `getOfficeModel(…, { withPrivate: false })` and `officeModelRepository` (Phase 2); Task 3, 6, 7 exports.
- Produces: page gates exactly as `office/page.tsx` (requireMember → managed_office → rank 0 → notFound), passes `{ model: OfficeModel; rank: number; companyId: string }` to `OfficeEditor`. `OfficeEditor` holds selection (`{ kind: 'site' } | { kind: 'tower'; id } | { kind: 'new-tower' }`) and `EditorState`; after any successful action calls `router.refresh()`. `ShapePad` props `{ width: number; height: number; imageUrl: string | null; mPerPx: number; outlines: { id: string; name: string; ring: Pt[]; selected: boolean; ghost?: boolean }[]; editing: Pt[] | null; state: EditorState; readOnly: boolean; onEvent(e: EditorEvent): void; onSelect(id: string | null): void; onEditingChange(p: Pt[]): void }` — draws image or a grid (lines every 10 m, stronger every 50 m), outlines (selected azure `#38b6ff`, ghost dashed), corner handles on `editing` (drag moves; click on an edge inserts; Delete removes the selected corner), the trace draft and scale points; pan by dragging empty space, wheel zoom via `zoomAt`. `SiteSetup`: blank grid form (`setGridAction`), site plan upload (`replaceSiteImageAction`, or the D12 flow when towers exist and there is no image: upload → scale tool two clicks + distance → `moveAll` drag preview → Save calls `importSiteImageAction` once; Cancel discards), "Set scale" (two clicks + metres → `setScaleAction`), "Move all" (drag → `moveAllAction`), and the line `Scale: <k> m per pixel` plus `— a guess until you set it from two points` when `site_scale_calibrated` is false. Read-only: no toolbar, no forms, no handles.

- [ ] **Step 1:** UI glue without a DOM test environment; behaviour is covered by Tasks 3, 6, 7 and checked in Task 10. Record the ruling.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** `pnpm test`, `pnpm typecheck` → pass. Stop the dev server before `pnpm build` (CLAUDE.md); build passes and public routes still show `●`.
- [ ] **Step 4: Commit** `feat(office): editor workspace, shape pad and site setup`.

### Task 9: Buildings, towers, floors and level details panels

**Files:**
- Create: `web/components/admin/office/editor/BuildingsPanel.tsx`, `TowerPanel.tsx`, `OfficeFloorList.tsx`, `LevelDetails.tsx`
- Modify: `web/components/admin/office/editor/OfficeEditor.tsx` (side-panel tabs Site | Buildings | Tower | Floors)

**Interfaces:**
- Consumes: Task 6 actions; Task 3 presets; `ShapePad` editing props (Task 8).
- Produces: `BuildingsPanel` — list with add / rename / reorder (up/down) / delete (towers become ungrouped — say so in the confirm line). `TowerPanel` — new tower: Rectangle or L-shape fields (width, depth, arm width, foot depth, angle) placed at the next pad click, or Trace; then name, building, kind (Office tower / Amenity), basements, floors above ground, default floor height; Save → `createTowerAction`; existing tower: same fields with the outline editable on the pad → `updateTowerAction` / `setFloorCountAction`; Delete → `deleteTowerAction`; shows `Base outline: <area> m²`. `OfficeFloorList` — the tower's floors (label editable inline → `setFloorLabelAction`, own height or "default", "own outline" marker, unit count), a range form (from, to, height or "use default", outline: "keep" / "draw for this range" (pad shows the base as ghost, "Start from base outline" copies it) / "use base outline") → `applyFloorRangeAction`, and per-floor plan upload → `setFloorPlanAction` with the D14 warning when a floor with units would stretch (proportions change > 5%). `LevelDetails` — the placeholder fields per level (building: description, amenities; tower: description, total area, year built, amenities; floor: description, lettable area), each Save calling its details action.

- [ ] **Step 1:** Same ruling as Task 8.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** `pnpm test`, `pnpm typecheck`, `pnpm build` (dev server stopped) → pass.
- [ ] **Step 4: Commit** `feat(office): building, tower, floor and level-detail panels`.

### Task 10: Browser check on a test project

**Files:** none new (fixes go into the files they belong to, each with a failing test first where a pure function is at fault).

- [ ] **Step 1:** Create a draft managed-office project "Editor Test" (slug `editor-test`) under company Office Demo through the existing Create Project screen (the owner is signed in in Browser 1).
- [ ] **Step 2:** In the editor, with GIF recording (`phase3_office_editor.gif`), check and see each on screen: blank grid 300 × 200 m; a 20 × 30 m rectangle tower and an L-shape tower (3D view: footprint bbox measures 20 × 30 m, L area matches); a podium tower (G–2 at 5 m, wide outline; 3–12 narrower) drawn correctly in 3D from three angles; a site plan image uploaded on a second test project and a tower traced over it; that image replaced by the same picture at another resolution — outlines stay on the drawing; the grid → image import on "Editor Test" lines towers up after Move all; lowering a floor count below a floor with a unit (insert one test unit row via SQL on the test project only) is refused with the sentence; Manyata's 3D view unchanged (compare with the Phase 2 GIF frames). A viewer-rank session cannot be signed in from the extension: read-only is covered by the SQL `viewer cannot …` checks (Tasks 1–2) and the rank gate in the page; ledger that.
- [ ] **Step 3:** Delete both test projects (`delete from projects where slug in ('editor-test', 'editor-test-image') and company_id = <office-demo id>`), confirm counts return to the Manyata-only state.
- [ ] **Step 4: Commit** any fixes, ledger the rulings.

### Task 11: Knowledge base and docs

**Files:**
- Modify: `knowledge/modules/office.md` (editor, functions, pad, slabs), `knowledge/INDEX.md`, `knowledge/tables/*` entries for `office_projects` / `office_floors` / `floors` (new columns, functions that write them — follow `knowledge/README.md`), `docs/managed-office/03-implementation-plan.md` (Phase 3 done note), `docs/managed-office/05-database-schema.md` (two columns, functions list), `docs/managed-office/README.md` (status); copy `docs/managed-office/*.md` to `../managed-office-docs/`.
- Create: `knowledge/flows/office-edit-model.md` (site → buildings → towers → floors, the D12 import flow, refusals).

- [ ] **Step 1:** Update the files.
- [ ] **Step 2:** `node knowledge/check.mjs --strict` → 0 errors, every source file covered.
- [ ] **Step 3: Commit** `docs(office): knowledge base and plan for Phase 3`.
