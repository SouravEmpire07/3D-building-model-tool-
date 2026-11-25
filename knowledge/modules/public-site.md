---
id: modules/public-site
type: module
title: Public tenant site
summary: The buyer-facing pages under app/(public)/[company] (company landing, project landing, documents, unit detail) plus their shared components, all statically generated with the cookie-free anon client.
pattern: server
files:
  - web/app/(public)/[company]/layout.tsx
  - web/app/(public)/[company]/page.tsx
  - web/app/(public)/[company]/not-found.tsx
  - web/app/(public)/[company]/[project]/page.tsx
  - web/app/(public)/[company]/[project]/documents/
  - web/app/(public)/[company]/[project]/[identifier]/
  - web/components/public/
  - web/components/project/
  - web/components/unit/
tables:
  - public.companies
  - public.company_subscriptions
  - public.projects
  - public.units
  - public.buildings
  - public.floors
  - public.unit_shapes
  - public.unit_images
  - public.unit_documents
  - public.project_documents
  - public.charge_templates
  - public.charge_overrides
depends_on:
  - modules/proxy-and-tenancy
  - modules/lib-supabase
  - modules/seo
  - modules/db-functions
  - modules/api-public
used_by:
  - modules/site-plan-viewer
  - modules/project-map
  - flows/public-page-render
  - flows/unit-enquiry
  - flows/office-public-view
  - flows/document-download
updated: 2026-11-25
---

# Public tenant site

## Purpose
Everything a buyer sees on `{slug}.xploresft.com`, except the two full-screen views
([site-plan-viewer](site-plan-viewer.md) at `/plan`, [project-map](project-map.md) at `/map`).
The company is never in the public URL: `web/proxy.ts` rewrites `/foo` to `/{slug}/foo`, so these
files see a `[company]` param (see [proxy-and-tenancy](proxy-and-tenancy.md)).

## Key files
- `[company]/layout.tsx` → tenant shell. Resolves the company (`getCompany`, React-cached), calls
  `notFound()` if missing, then the **subscription gate**: `isCompanyActive(company.id)` false ⇒
  renders `components/public/PausedSite.tsx` instead of the whole subtree (plan and map included).
  Also sets the title template `%s · <legal name>` and `metadataBase`.
- `[company]/page.tsx` → company landing: published projects as cards (thumbnail, else hero), with
  available count and cheapest `total_price` computed from ALL company units (`limit 5000`).
- `[company]/[project]/page.tsx` → project landing: hero, stats (`availability`, `cheapestPrice`),
  `Gallery` from `projects.tile_images`, `ExploreTiles` (Map tile only if `map_view_enabled`),
  project-level `EnquiryForm` (kind `callback`). A managed office instead shows Units / Available now /
  Becoming available from public office rows, a "3D model" tile and an "Explore the 3D model" button
  (see [office](office.md)); its `/plan` is the office 3D viewer, not the site-plan viewer.
- `[project]/documents/page.tsx` → `getProjectDocuments` + `DocumentList`; every link is `/api/docs/{id}`.
- `[project]/[identifier]/page.tsx` → unit detail (an office unit redirects to `/plan?unit=<id>`): specs, `UnitPricing`, interior plan, 360 URL
  (a link only — no viewer installed), unit `EnquiryForm` (only when status is `available`),
  unit documents, "See it on the site plan" link (only when a `unit_shapes` row exists).
- `[company]/not-found.tsx` → tenant 404 page.
- `components/public/` → `PublicShell` (header + footer, opted into PER PAGE), `SiteHeader`,
  `SiteFooter`, `ProjectNav` (breadcrumb + tabs), `PausedSite` (inline styles, no Tailwind).
- `components/project/ExploreTiles.tsx` → link tiles; `components/unit/` → `EnquiryForm`
  (client), `Gallery` (client, next/image), `UnitPricing` (client), `DocumentList` (server).

## Data access
- Server Components only, through `createStaticClient()` (anon key, no cookies) from
  `web/lib/supabase/server.ts` and the shared readers in `web/lib/queries.ts`
  (`getProjectBySlug`, `listUnitsForProject`, `getProjectDocuments`, `getUnitImages`,
  `getUnitDocuments` — the last two use an untyped anon client because `types/db.ts` lacks those tables).
- Anon RLS is the real filter: `projects_anon_read` = `is_published AND company_is_active(company_id)`;
  units/buildings/floors/charge_templates/project_documents use `project_is_public(project_id)`;
  unit_images/unit_documents/unit_shapes/charge_overrides go through their unit's project.
  `companies_anon_read` is `USING (true)` — every company row is anon-readable, paused or not,
  which is what lets the layout show the paused company's name.
- Unit price: RPCs `unit_effective_rate(p_unit)` and `unit_charges(p_unit)` (SECURITY INVOKER, so anon
  RLS applies inside). The shown total is the stored `units.total_price` (maintained by the
  `units_after_write` trigger), not a client sum. See [db-functions](db-functions.md).
- Writes: none here. Enquiries go to `POST /api/enquiries` ([unit-enquiry](../flows/unit-enquiry.md)).

## Invariants and gotchas
- **Static generation:** every page and the layout export `revalidate = 300` AND
  `generateStaticParams() { return [] }`. On a param'd route `revalidate` alone is silently ignored
  and the route goes dynamic. Never read `cookies()` or `searchParams` here. There is no
  `revalidatePath` anywhere in the app, so admin edits reach the public site only after ≤ 5 min.
- **Header/footer are not in the layout** because the layout also wraps `/plan` and `/map`, which own
  every pixel. Each normal page wraps itself in `PublicShell`. The gate, by contrast, MUST stay in the
  layout so it covers every public route.
- **Pricing convention** (`UnitPricing.tsx`): base = rate × area, with the rate EXCLUDING
  premiums; total = base + every itemised charge. `per_sqft` charges × area; `percentage` uses
  `basis` (`base` or `base_plus_charges`, the latter computed after flat and per-sqft lines).
  Premiums are itemised, never folded into the rate. Rate = `unit_effective_rate` → `rate_override`,
  else `base_rate_per_sqft` + floor rise above `floor_rise_from_level`.
- Unit pages are `noIndex` (robots `index:false, follow:false`) — the comment in
  `[identifier]/page.tsx` says "link-followable", but `buildMetadata` also sets `follow:false`.
- `[company]/not-found.tsx` claims it keeps header and footer, but it renders neither (no
  `PublicShell`). A missing company raises `notFound()` in the LAYOUT, which Next resolves to the
  root `app/not-found.tsx`, not this file.
- Unit identifiers containing a `.` never reach these pages: the proxy matcher skips any path with a
  dot (`proxy.ts` matcher `.*\..*`).
- Ownership (`landlords`, `unit_landlords`) must never be read or shown here (no anon policy).
- `SiteHeader` uses a bare `<img>` for the logo on purpose (admin-supplied host may not match
  `images.remotePatterns`); photos use `next/image` with quality ≤ 75.

## Entry points
Requests to any tenant host (see [public-page-render](../flows/public-page-render.md)).
Links out: `/plan`, `/map`, `/documents`, `/api/docs/{id}`, `POST /api/enquiries`.
