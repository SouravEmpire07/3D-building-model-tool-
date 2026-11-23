---
id: modules/site-plan-viewer
type: module
title: Site plan viewer (/plan)
summary: The full-screen pan/zoom/tilt image viewer at /{project}/plan that draws unit polygons over the site plan or a floor plan, with filters, a status legend, a unit card and a (currently dead) realtime status feed.
pattern: old
files:
  - web/app/(public)/[company]/[project]/plan/
  - web/components/site-plan/
tables:
  - public.projects
  - public.buildings
  - public.floors
  - public.units
  - public.unit_shapes
depends_on:
  - modules/lib-supabase
  - modules/public-site
  - modules/seo
used_by:
  - flows/site-plan-live-status
  - decisions/known-issues
updated: 2026-11-23
---

# Site plan viewer

## Purpose
Lets a buyer walk a project's plan and open any unit. One component over one **surface** at a time:
the project site plan (plots, building footprints) or one floor plan. Always available — unlike
`/map`, it is NOT gated by `map_view_enabled`. It does not use MapLibre (deliberately).

## Key files
- `plan/page.tsx` → Server Component, `revalidate = 300` + empty `generateStaticParams`. Reads with
  `createStaticClient()`: `getCompanyBySlug` (uncached, unlike the layout's `getCompany`),
  `getProjectBySlug`, `getProjectBundle` (buildings+floors, units ≤ 5000, unit_shapes of the whole
  company ≤ 10000 then filtered to this project's units). Emits `<link rel="preload">` for the
  default surface image, then renders `PlanShell` in a `100dvh` main. No `PublicShell` header.
- `PlanShell.tsx` → `'use client'` wrapper whose only job is `next/dynamic(..., { ssr: false })`
  of the viewer. `ssr:false` is illegal in a Server Component (fails at request time, invisible to
  tsc), and the viewer needs the viewport and the image's natural size anyway.
- `SitePlanViewer.tsx` (~1250 lines) → state, transforms, gestures, hit-testing, rendering, realtime.
- `types.ts` → `Surface` types, `buildSurfaces` (site plan first when plotted / has site shapes / no
  floors; then floors of sellable buildings, bottom-up), `defaultSurface`, filters and facets
  (area bands of 250 sqft, price scale), `matchesFilters` (takes an effective status).
- `geometry.ts` → `cleanPolygon` (validate + clamp, NO y flip), `scalePolygon`,
  `roundedPolygonPath`, `polygonCentroid`, `pointInPolygon`, `planMatrix` / `unprojectPoint`,
  `PERSPECTIVE = 1400` (must equal the viewport's CSS `perspective`).
- `FilterBar.tsx`, `StatusLegend.tsx` (legend entries double as the status filter),
  `SurfaceSwitcher.tsx` (elevator-style floor picker), `UnitPopup.tsx` (card portalled to
  `document.body`, links to `/{project}/{identifier}`), `chrome.ts` (dark-glass CSS string injected
  by the viewer; nothing outside this folder may use those classes).

## Data access
Initial data comes from the page via anon RLS (`project_is_public` on units, buildings, floors;
unit_shapes via the unit's project). The viewer itself opens ONE browser Supabase client
(`createBrowserClient`) for a realtime channel `plan-{projectId}`: `postgres_changes` UPDATE on
`public.units` filtered `project_id=eq.{id}`, merged into a `statusOverride` map used by
`effectiveStatus()`. **The `supabase_realtime` publication has no tables, so this channel receives
nothing today** — status on the plan is as fresh as the 5-minute ISR. See
[site-plan-live-status](../flows/site-plan-live-status.md) and [known-issues](../decisions/known-issues.md).

## Transform stack and framing
- Viewport div (CSS `perspective: PERSPECTIVE`) → translate/scale div (`preserve-3d`) → rotate div
  `rotateX(pitch) rotateZ(bearing)` which must stay **FLAT** (no `preserve-3d`) → `<img>` +
  polygon `<svg>` in one plane. With `preserve-3d` there, Chrome hit-tests each polygon as its own
  3D layer and the receding half of a tilt becomes unclickable.
- Coordinates: polygons are in the surface's AUTHORING box (`site_plan_width/height`, or
  `plan_width/height`, fallbacks 2000×1400 / 1200×800) and are scaled to the image's measured
  natural size on load, so a replaced image of different size still registers.
- Rests at FIT (letterboxed on a dark vignette), intro push-in from 0.86× fit over 1250 ms
  (skipped under reduced motion), springs back to fit, pan clamped to the image, zoom up to 8× fit.
  Tilt stops 0/34/56°, right-drag tilts/rotates, pinch rotates.

## Hit-testing and pointer rules
- `hitAtPoint` uses `document.elementFromPoint()` first (`closest('[data-shape-id]')`, then
  `[data-building-id]`); fallback unprojects through `planMatrix` and runs `pointInPolygon` over
  matching shapes. Never read `e.target` at pointerdown — `setPointerCapture` is taken on the viewport
  in the same handler, so the target lies.
- The viewport owns pointerdown/move/up; a tap (movement < 6px mouse / 10px touch) selects. Tapping a
  building footprint on the site plan switches to that building's lowest floor.
- Overlays (FilterBar, StatusLegend, SurfaceSwitcher, UnitPopup) call `stopPropagation()` on
  pointerdown; polygons must NOT. Filtered-out units are drawn as ghosts with `pointer-events:none`
  and are skipped by the fallback. Labels are `pointer-events:none` so they never shadow a polygon.

## Invariants and gotchas
- FilterBar, UnitPopup, StatusLegend, SurfaceSwitcher are `React.memo`; the viewer memoises their
  inputs (`useMemo`/`useCallback`) so pan/zoom/hover state changes do not re-render them.
- Unit polygons render as `roundedPolygonPath` `<path>`s; status colours come from `STATUS_COLOR`.
- The unit page links here as `/plan?unit={identifier}`, but the viewer never reads `unit` (no
  `useSearchParams` anywhere) — the deep link opens the plan with nothing selected.
- `isMobile = innerWidth < 768` switches padding, label sizes and the popup to a bottom sheet.

## Entry points
`/{project}/plan` (tiles and `ProjectNav` link here). Out: `UnitPopup` → unit detail page.
