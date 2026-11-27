# Office 3D landscaping (round 2) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lawn, paved aprons, roads (real ones for Manyata from OpenStreetMap, a perimeter road otherwise) and trees in the office 3D view.

**Architecture:** Road centre lines live in a new nullable `office_projects.site_roads` (jsonb, site pixels). `buildScene` turns them into metres and plants the trees once (pure rules in `web/lib/office/landscape.ts`, unit-tested); `svg-renderer.ts` draws ground detail in the ground layer and trees in depth order with the towers.

**Tech Stack:** Postgres (Supabase), TypeScript, SVG, Vitest, Python (seed script).

**Spec:** `docs/superpowers/specs/2026-11-27-office-3d-landscaping-design.md` (L1–L6)

## Global Constraints

- SVG only; every landscaping path `pointer-events: none`; heights, picking, status colours, camera and plan views unchanged.
- Lawn pale and greyed, never close to the Available green `#22c55e`; no ground in the floor / unit plan views (already so: the ground fades with `1 - planMix`).
- Road classes `'main' | 'street' | 'service' | 'path'`; OSM mapping: trunk, trunk_link, primary, secondary, tertiary, tertiary_link → main; residential, unclassified, living_street → street; service → service; footway, path, pedestrian, steps → path. Left out: `tunnel=yes`, negative `layer`, `proposed`, `construction`.
- Sizes (L3): apron ~6 m; fallback road 7 m; tree rows every ~14 m; canopy radius 2.5–4 m, height 6–10 m.
- Trees: stable per site (hash, no `Math.random`); never inside a building outline, within 6 m of one, or on a road.
- `site_roads` shape: `{ "source": "osm", "roads": [{ "k": "<class>", "p": [[x, y], …] }] }`, site pixels, clipped to the site.
- Credit "© OpenStreetMap contributors" shown on the 3D view when `source` is `osm`.
- Commit trailer `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`; no push.

## Review Focus

1. `site_roads` holding rubbish (a string, a road with one point, NaN, a missing class) → the view still loads, the bad road is skipped (Task 2 test).
2. A site with no room (tiny site, or covered by buildings) → no fallback road and no trees rather than trees inside buildings (Task 2 test).
3. A very large site → tree count capped, generation fast (Task 2 test: count ≤ cap, under 300 ms for Manyata-sized input).
4. A tree beside a long or L-shaped building → drawn behind it when it is behind, in front when in front (Task 2 `treeSlots` tests; Task 3 browser check while orbiting).
5. Tint on / a tower focused → landscaping does not change any status or selection colour, and takes no clicks (Task 3 browser check).

---

### Task 1: Storage and Manyata's roads

**Files:** Create `supabase/migrations/20261127120000_office_site_roads.sql`, `supabase/seed/manyata/osm_roads.json`, `supabase/seed/manyata/build_roads.py`, `supabase/seed/office_demo_manyata_roads.sql`; modify `web/types/db.ts` (`OfficeProject.site_roads: unknown | null`).

**Produces:** column `office_projects.site_roads jsonb null` with check `site_roads is null or jsonb_typeof(site_roads) = 'object'`; Manyata's row filled.

- [ ] Migration: add the column, the check and a comment. Apply to live; verify the column exists and both office projects have it null.
- [ ] `build_roads.py`: reuse `build_seed.py`'s `load_osm`, `find`, `outline_of`, `to_metres` and the same offset (`MARGIN_M - min`); assert the computed site is 914 × 1379; map classes, drop excluded ways, clip each line to the site rectangle (splitting where it leaves), simplify (Douglas–Peucker, 1 m), round to 0.1; write the UPDATE (by company slug + project slug) and print counts per class and the payload size.
- [ ] `osm_roads.json`: the Overpass response trimmed to ways that touch the site (id, tags `highway` / `tunnel` / `layer`, geometry), with the ODbL credit in the file.
- [ ] Apply the UPDATE to live; verify `jsonb_array_length(site_roads->'roads')` matches the script's count and Demo Office Park stays null.
- [ ] Run the four office check scripts' counts are unaffected (Phase 1 script re-run). Commit `feat(office): site_roads column and Manyata's roads from OpenStreetMap`.

### Task 2: Landscape rules

**Files:** Create `web/lib/office/landscape.ts`, `web/lib/office/landscape.test.ts`; modify `web/lib/office/scene.ts`, `web/lib/office/scene.test.ts`.

**Produces:**
- `type RoadKind = 'main' | 'street' | 'service' | 'path'`; `type Road = { kind: RoadKind; line: Pt[] }`; `ROAD_WIDTH: Record<RoadKind, number>` (main 9, street 7, service 5, path 2).
- `parseRoads(raw: unknown, k: number): { roads: Road[]; source: 'osm' | null }` — metres = px × k; skips anything malformed.
- `perimeterRoad(site: Pt[]): Road | null` — a closed street-class loop inset from the site's bounding box; null when a side is under 60 m.
- `type Tree = { x: number; y: number; r: number; h: number }`; `TREE_CAP = 1200`; `plantTrees(site: Pt[], rings: Pt[][], roads: Road[], seed: string): Tree[]`.
- `treeAlpha(canopyPx: number): number` — 0 below 3, 1 from 5.
- `treeSlots(trees: Tree[], towers: { ring: Pt[]; height: number }[], yaw: number): number[]` — `towers` in back-to-front paint order; slot `i` means "paint before tower `i`" (`towers.length` = after all).
- `Scene` gains `roads: Road[]`, `trees: Tree[]`, `roadsSource: 'osm' | null`; all shifted like the site.

- [ ] Failing tests: `parseRoads` (valid input scaled by k; a string, null, a one-point road, NaN coordinates, an unknown class → skipped, no throw); `perimeterRoad` (every point inside the site; null for a 40 × 40 site); `plantTrees` (same result twice; none inside or within 6 m of a ring; none within a road's half width + 1.5 m; all inside the site; a different seed gives different trees; a 2 km × 2 km site with a long road stays ≤ `TREE_CAP` and under 300 ms; a site fully covered by a building gives none); `treeAlpha(2.9) === 0`, `(5) === 1`; `treeSlots` at yaw 0 for one box tower: a tree nearer the camera → slot 1, a tree behind → slot 0; a tree in the notch of an L-shaped tower, behind its front wing → slot 0; between two towers → slot 1 of 2.
- [ ] Run — FAIL; implement; run — PASS.
- [ ] `buildScene`: roads from `m.office.site_roads` via `parseRoads`, else `perimeterRoad(site)` when there is at least one tower; trees via `plantTrees(site, tower rings, roads, project id)`. Scene tests: a model with roads carries them in metres and shifted; a model without gets the perimeter road and `roadsSource` null.
- [ ] Commit `feat(office): landscape rules — roads, perimeter fallback, trees, depth slots`.

### Task 3: Drawing, credit, checks

**Files:** Modify `web/components/office/renderer/svg-renderer.ts`, `web/components/office/viewer/OfficeViewer.tsx`, `web/components/office/viewer/viewer.css`; knowledge `modules/office.md`, `flows/office-model-view.md`, `tables/public.office_projects.md`.

- [ ] Ground layer, in this order: lawn (site fill), roads (one stroked path per class, round joins, width × zoom, a dashed centre line on `main` only when zoomed in), aprons (each tower outline stroked ~12 m wide in paving colour and filled), tree shadows (one path), then the existing building shadows. Add `stroke-linejoin`, `stroke-linecap`, `stroke-dasharray` to `PATH_DEFAULTS`.
- [ ] Trees in the mass layer: before each tower in paint order, the trees of that slot (and after the last tower, the rest) as three paths — trunks, canopy, highlight. Skip trees off screen; opacity × `treeAlpha(r × 2 × zoom)` × mass alpha; hidden when the plan mix passes 0.55; slots recomputed only when the yaw changes.
- [ ] Credit: when `scene.roadsSource === 'osm'`, a small "© OpenStreetMap contributors" link (to `https://www.openstreetmap.org/copyright`, new tab) at the bottom right of the stage, clear of the unit card.
- [ ] `pnpm vitest run`, `tsc --noEmit` — PASS. Browser: Manyata (roads between buildings, trees in front / behind while orbiting, credit line, tint and selection exact, clicks unchanged, overview smooth) and Demo Office Park (perimeter road, trees, no credit). Knowledge updated, strict check 0 errors. Commit `feat(office): lawn, aprons, roads and trees in the 3D view`.
