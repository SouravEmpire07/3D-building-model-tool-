---
id: modules/office
type: module
title: Managed office (layered)
summary: The managed-office project type — types, pure maths, the SVG model viewer and the layered screen-to-action-to-service-to-repository code. Phase 1 created drafts; Phase 2 added the 3D staff view and the Manyata demo.
pattern: layered
files:
  - web/types/office.ts
  - web/lib/office/
  - web/lib/slug.ts
  - web/server/office/
  - web/components/admin/office/
  - web/components/office/
  - web/app/(admin)/admin/(dash)/projects/[id]/office/page.tsx
  - supabase/seed/manyata/
  - supabase/seed/office_demo_manyata.sql
  - web/vitest.config.ts
  - supabase/tests/office_phase1_checks.sql
  - supabase/migrations/20261123112820_office_review_fixes.sql
tables: [public.office_projects, public.office_blocks, public.office_buildings, public.office_floors, public.office_units, public.office_leases, public.office_lease_documents, public.projects]
depends_on: [decisions/data-access-patterns, modules/db-functions, modules/lib-auth, modules/lib-supabase]
used_by: [flows/create-and-publish-project, flows/office-model-view, modules/admin-projects]
updated: 2026-11-24
---

# Managed office

Plan and decisions: `docs/managed-office/` (phases 0–6). Phase 1 (23 Nov 2026) built the
foundations; Phase 2 the model viewer and demo data; the editor (3–4) and public page (5) come later.

## Key files
- `web/types/office.ts` — enums and row types for the seven office tables (`type` aliases only).
  Wired into `Database` in `web/types/db.ts`.
- `web/lib/office/status.ts` — office status vocabulary: labels, colours (taken from the locked
  residential palette, no new hue), `OFFICE_STATUS_HATCHED` (notice only), and
  `OFFICE_TO_UNIT_STATUS`, which mirrors the database sync trigger. Pure; tested by `status.test.ts`.
- `web/lib/slug.ts` — `slugify()` shared by `CreateProject` and the office service.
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
  project (Phase 1: header, site scale, list of upcoming steps).
- `supabase/tests/office_phase1_checks.sql` — 18 database checks; safe on live (always rolls back).

### Maths (`web/lib/office/`, pure, Vitest)
- `geometry.ts` — area, winding (`isCCW` uses the reference renderer's rule), centroid, `splitPolygonX` (wings/parts).
- `projection.ts` — orthographic yaw/elevation camera; `toScreen`.
- `massing.ts` — wall culling (`visibleWalls`) and painter's order (`orderBackToFront`): SVG has no depth buffer.
- `camera.ts` — `ELEV` per view, `fitCamera`, `nearestAngle` (yaw is unbounded), easing.
- `scene.ts` — `buildScene(OfficeModel)` → `Scene` in metres, **centred on the site** (the camera orbits the origin);
  basements and towers without footprint/floors are skipped; floor-plan px map onto the footprint bbox.
- `view-state.ts` — compound → tower → floor → unit, `back` (Escape), `crumbs`.
- `status.ts` — also `floorTally` / `floorTint` (all-blocked floors tint grey).

### Viewer (`web/components/office/`)
- `renderer/svg-renderer.ts` — imperative, pooled SVG (no per-frame React render); notice = hatch pattern.
- `renderer/plate-fill.ts` — plate colours; a NEUTRAL base under a flattened plan (azure would tint every status).
- `renderer/camera-controller.ts` — the glide itself, clock-injected and tested: a user grab mid-glide snaps the plan
  mix to its target (else the picture freezes half massing, half plan).
- `renderer/use-camera.ts` — drag orbit, wheel/pinch zoom, taps, eased `goTo` (reduced motion → jump). CLAUDE.md allows
  this SVG camera easing in office viewers only (decision 28).
- `viewer/OfficeViewer.tsx` + Breadcrumb, FloorSelector, UnitCard (staff-only block), Legend; `viewer.css` scoped to
  `.ov-root`, ivory palette, no dark mode.
- Picking uses `document.elementFromPoint` and `data-tower` / `data-floor` / `data-unit`; labels ignore pointer events.

### Demo data
- `supabase/seed/manyata/build_seed.py` turns `buildings.csv`, `availability.csv` and OSM outlines
  (`osm_buildings.json`, © OpenStreetMap contributors, ODbL) into `supabase/seed/office_demo_manyata.sql` — company
  `office-demo`, project `manyata-tech-park` (draft). Safe to re-run (deletes the project first). Every lease's notes say
  the terms are illustrative (decision 31).

## Data access
- Create: `CreateProject` (office tile) → `safeAction(createOfficeProjectAction)` → service →
  repository → `rpc('office_create_project')` → `projects` + `office_projects` atomically.
- Read: `projects/[id]/page.tsx` → `getOfficeProject` → repository → `office_projects`.
- Model: `projects/[id]/office/page.tsx` → `getOfficeModel` (`office-model.repository`, by project, paged) →
  `buildScene` on the server → `OfficeViewer`. Every paged read ends its ORDER BY with a unique column (OFFSET paging
  over ties repeats or skips rows). Lease facts (`privateByUnit`) only for rank ≥ 2, passed separately.
- The browser never queries office tables (future exception: the realtime status subscription).

## Invariants
- Residential code is not routed through this module and keeps the `old` pattern.
- `office_leases` / `office_lease_documents` are staff-only: never add an anon policy, never select
  them from a public page.
- `units.status` for an office unit is owned by the sync trigger; office screens change
  `office_units.office_status`, never `units.status`.

## Entry points
- `/admin/projects/new` (Managed office tile) and `/admin/projects/[id]` (branches to `OfficeManage`
  when `project.kind === 'managed_office'`).
- Tests: `cd web && pnpm test`; database: run the check script with the Supabase MCP `execute_sql`.
