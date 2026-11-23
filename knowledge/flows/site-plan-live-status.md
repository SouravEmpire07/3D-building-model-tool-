---
id: flows/site-plan-live-status
type: flow
title: Site plan live status
summary: Plan page load through SitePlanViewer to its realtime subscription on units — which is broken today because the supabase_realtime publication contains no tables.
files:
  - web/app/(public)/[company]/[project]/plan/page.tsx
  - web/components/site-plan/PlanShell.tsx
  - web/components/site-plan/SitePlanViewer.tsx
  - web/components/site-plan/types.ts
  - web/lib/queries.ts
  - web/lib/supabase/client.ts
tables:
  - public.units
  - public.unit_shapes
  - public.buildings
  - public.floors
  - public.projects
depends_on:
  - modules/site-plan-viewer
  - modules/lib-supabase
  - flows/public-page-render
  - flows/unit-status-change
  - decisions/known-issues
updated: 2026-11-23
---

# Site plan live status

> **Broken today.** The `supabase_realtime` publication has NO tables, so the channel in step 5
> subscribes successfully but never receives an event. What a buyer sees on `/plan` is the unit
> status as of the last ISR render (≤ 300 s old); a reload after the cache expires is the only way
> to see a change. See [known-issues](../decisions/known-issues.md) #1.

1. **Request** — `/{project}/plan` goes through the proxy rewrite and the `[company]` layout gate
   exactly as in [public-page-render](public-page-render.md). Paused company ⇒ `PausedSite`.
2. **Server read** — `plan/page.tsx` `PlanPage` with `createStaticClient()`:
   `getCompanyBySlug` → `getProjectBySlug` → `getProjectBundle` (`web/lib/queries.ts`):
   `buildings` + nested `floors` (by `project_id`, ordered), `units` (`UNIT_COLUMNS`, ≤ 5000),
   `unit_shapes` by `company_id` (≤ 10000, then filtered to this project's unit ids because
   `unit_shapes` has no `project_id`). All under anon RLS (`project_is_public`). The page computes
   `buildSurfaces` / `defaultSurface` only to emit `<link rel="preload">` for the first image.
   Rendered statically, `revalidate = 300`.
3. **Client boundary** — `PlanShell` (`'use client'`) loads `SitePlanViewer` with
   `next/dynamic({ ssr: false })`; the server HTML contains only a placeholder div.
4. **Viewer mount** — `SitePlanViewer` builds surfaces, measures the viewport (ResizeObserver) and
   the image's natural size, then frames at fit. Status colours come from each unit's
   `status` via `effectiveStatus(unit)` = `statusOverride[unit.id] ?? unit.status`.
5. **Subscription** — an effect keyed on `project.id`: `createBrowserClient()` (anon key; a
   signed-in admin's cookie session would be used if present on the same host) →
   `.channel('plan-' + project.id).on('postgres_changes', { event: 'UPDATE', schema: 'public',
   table: 'units', filter: 'project_id=eq.' + id }, …).subscribe()`. Cleanup unsubscribes and
   `removeChannel`s on unmount or project change.
6. **On an event (if the publication included `units`)** — `payload.new.{id,status}` is merged
   into `statusOverride`; `matchSet`, `countsBySurface`, the legend counts, the polygon fills and
   the filter result all recompute from `effectiveStatus`. Only `status` is taken from the payload —
   price or area changes would still need a reload. Realtime applies RLS to `postgres_changes`, and
   `units_anon_read` (`project_is_public`) would allow anon to receive them.
7. **Where updates originate** — admin status changes write `public.units`
   ([unit-status-change](unit-status-change.md)); trigger `units_before_write` stamps
   `status_changed_at`. Nothing in the public path calls `revalidatePath`, so the static HTML stays
   stale for up to 300 s regardless of realtime.

## Failure cases
- Publication empty (current state): no events, no error, no UI indication — the plan is silently
  static.
- To fix: add `public.units` to `supabase_realtime` in a NEW migration (never edit the baseline).
  Consider whether anon should receive every column of the updated row, since the payload is the
  full row the anon policy allows.
- `/map` has no subscription at all; the unit page shows the ISR-time status.
