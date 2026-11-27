# Office 3D realism + zoom toward the cursor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The office 3D view feels taller and realistic (lower camera, lit facades with window bands, roof edges, ground
shadows, sky) with true heights, and wheel/pinch zoom toward the pointer.

**Architecture:** Pure maths in `lib/office/` (`zoomAt` in `projection.ts`; new `facade.ts`), unit-tested; the SVG
renderer and camera hook consume it. No new dependency, no canvas.

**Tech Stack:** React 19, TypeScript, SVG, Vitest (node).

**Spec:** `docs/superpowers/specs/2026-11-27-office-3d-realism-design.md` (R1–R6)

## Global Constraints

- True heights only (R1): never scale `z`.
- `ELEV.compound` ≈ 0.70, `ELEV.tower` ≈ 0.75 rad (R2); `floor`/`unit` unchanged; all within `ELEV_MIN` 0.62.
- Sun from the south-west (R3), one fixed world direction.
- Window bands fade out below ~6 px on-screen floor height (R4).
- Window, slab-line and shadow paths: `pointer-events: none`; status colours, `#38b6ff` selection and plan views unchanged.
- Changes only in `web/lib/office/`, `web/components/office/renderer/`, `web/components/office/viewer/viewer.css`.
- Commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; no push.

## Review Focus

1. Wheel zoom at the zoom limits (`ZOOM_MIN`/`ZOOM_MAX`) → no drift: the view must not slide when the zoom is clamped (Task 1 test).
2. Wheel over a floating panel (`.ov-panel`) → unchanged (no zoom), as today (Task 1, kept).
3. Clicking a tower wall where a window band is drawn → still selects the tower (Task 3: bands `pointer-events: none`; browser check).
4. Many towers at overview zoom → bands hidden by LOD, orbit stays smooth (Task 2 `windowAlpha` test + browser check).
5. Concave footprints (L-shapes) → shadow covers the union without holes or double-dark overlaps (Task 2 `shadowPolygons` test; one path per tower).

---

### Task 1: Zoom toward the pointer + lower camera

**Files:** Modify `web/lib/office/projection.ts`, `web/lib/office/projection.test.ts`, `web/components/office/renderer/use-camera.ts`, `web/lib/office/camera.ts` (ELEV)

**Interfaces:** Produces `zoomAt(cam: Camera, vp: Viewport, sx: number, sy: number, zoom: number): Camera` — returns
`cam` with `zoom` and `tx`/`ty` adjusted so the projected point under screen (sx, sy) stays there.

- [ ] **Step 1: Failing tests** (`projection.test.ts`): for a camera and viewport, the projected point at screen (sx, sy)
  before `zoomAt` maps back to the same (sx, sy) after it (within 1e-9) for zoom ×2 and ×0.5; at the screen centre
  `tx`/`ty` are unchanged; same zoom in → same camera.
- [ ] **Step 2: Run** `pnpm vitest run lib/office/projection.test.ts` — Expected: FAIL (not exported).
- [ ] **Step 3: Implement** (point under cursor in projected space: `p = (s - half)/zoom + t`; new `t = p - (s - half)/newZoom`). Run — PASS.
- [ ] **Step 4: Wire** `use-camera.ts`: wheel → clamp the new zoom, then `zoomAt` with the pointer position relative to the
  stage (`el.getBoundingClientRect()`); pinch → `zoomAt` about the two-pointer midpoint (relative to the stage). The clamp
  happens before `zoomAt`, so a clamped zoom moves nothing.
- [ ] **Step 5: Camera** — `ELEV` to `{ compound: 0.70, tower: 0.75, floor: 1.495, unit: 1.535 }`. Run `pnpm vitest run`, `tsc --noEmit` — PASS (update any test pinned to the old numbers, ledger it).
- [ ] **Step 6: Commit** `feat(office): zoom toward the pointer; lower camera for the overview and tower views`.

### Task 2: Facade maths

**Files:** Create `web/lib/office/facade.ts`, `web/lib/office/facade.test.ts`

**Interfaces:** Produces
- `SUN: Pt` — unit vector pointing toward the sun in world xy (south-west).
- `wallLight(a: Pt, b: Pt): number` — 0..1, how squarely the outward normal of CCW edge a→b faces `SUN` (0 when facing away).
- `wallColor(light: number): string` — hex between a shaded and a lit facade tone.
- `windowBand(z0: number, z1: number): { lo: number; hi: number }` — the glass band inside one floor (below the slab line).
- `windowAlpha(floorPx: number): number` — 0 below 6, 1 from 9, linear between.
- `shadowPolygons(ring: Pt[], height: number): Pt[][]` — footprint, footprint moved away from the sun by `height × k`, and one quad per edge joining them (to be drawn as ONE path so the union fills once).

- [ ] **Step 1: Failing tests:** a wall whose normal equals `SUN` → `wallLight` 1; opposite → 0; perpendicular → 0;
  `wallColor(0)` ≠ `wallColor(1)` and both valid `#rrggbb`; `windowBand(0, 4)` has `0 < lo < hi < 4`; `windowAlpha(5) === 0`,
  `windowAlpha(9) === 1`, `windowAlpha(7.5) === 0.5`; `shadowPolygons` of a 4-point ring returns 6 polygons, the moved
  footprint offset is opposite `SUN` with length proportional to height, and an L-shaped ring returns 2 + 6 polygons.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Commit** `feat(office): facade maths (light, windows, shadows)`.

### Task 3: Renderer — lit walls, windows, slab lines, roofs, shadows, sky

**Files:** Modify `web/components/office/renderer/svg-renderer.ts`, `web/components/office/viewer/viewer.css`

**Interfaces:** Consumes Task 2.

- [ ] **Step 1:** Walls: colour each visible wall with `wallColor(wallLight(a, b))`; batch walls into a few shade buckets
  (≤ 6 paths per slab) instead of one element per wall.
- [ ] **Step 2:** Per slab and floor: window bands (`windowBand`, inset ~3% of edge length each side) as one path per
  tower, glass tint, opacity `alpha × windowAlpha(floorH × zoom × cos(elev))`; slab lines as one stroked path per tower.
  Both `pointer-events: none`, no `data-tower`.
- [ ] **Step 3:** Roof: the top plate keeps `ROOF` but gets a darker 1 px parapet stroke; plates below stay as now.
- [ ] **Step 4:** Shadows: in the `ground` layer after the site, one path per tower from `shadowPolygons(t.ring, top z)`,
  low-opacity dark fill, faded with `massAlpha`.
- [ ] **Step 5:** Sky: `.ov-stage` background becomes a vertical gradient (pale blue-grey top → ivory horizon) keeping
  the existing tokens as the bottom stop.
- [ ] **Step 6:** `pnpm vitest run`, `tsc --noEmit` — PASS. Browser (dev server, Manyata staff 3D view): before/after
  screenshots of compound, a tower, a floor; tune colours/opacity by eye; click tower → floor → unit still works; tint
  toggle and status colours unchanged; zoom with the cursor on a corner building. **Commit** `feat(office): realistic facades, roofs, shadows and sky in the 3D view`.

### Task 4: Docs, build, review

- [ ] Knowledge (`knowledge/modules/office.md`, `flows/office-model-view.md`) — camera angles, zoom-at-pointer, facade rules; `node knowledge/check.mjs --strict` → 0 errors.
- [ ] `pnpm.cmd build` (no dev server running) — public routes `●`.
- [ ] **Commit** `docs(office): 3D realism and zoom-at-pointer notes`.
