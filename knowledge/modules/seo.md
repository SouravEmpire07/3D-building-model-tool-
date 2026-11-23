---
id: modules/seo
type: module
title: Per-tenant SEO and OG cards
summary: Derives brand, location, keywords and canonical origin from the company row, builds Next Metadata for every public page, and renders OG share images at /api/og.
pattern: server
files:
  - web/lib/seo/
  - web/app/api/og/
tables:
  - public.companies
  - public.projects
  - public.units
depends_on:
  - modules/proxy-and-tenancy
  - modules/lib-supabase
used_by:
  - modules/public-site
  - modules/site-plan-viewer
  - modules/project-map
  - modules/marketing
  - modules/app-shell
updated: 2026-11-23
---

# SEO

## Purpose
Every public page must publish URLs on the tenant's REAL origin (`https://{slug}.xploresft.com/...`),
never the internal `/[company]/...` path that Next sees after the proxy rewrite.

## Key files
- `lib/seo/site.ts`
  - `companyOrigin(slug)` → `https://{slug}.{TENANT_ROOT_DOMAIN}` in production,
    `http://{slug}.localhost:{PORT||3007}` in dev. `MARKETING_ORIGIN` → `booksft.{root}` (used by
    `app/not-found.tsx` and the marketing layout).
  - `tenantSeoFor(company)` → `TenantSeo`: name, `legalName` (`legal_name || name`), tagline (falls
    back to "Live property inventory in …"), location (locality, `area || region`, region, codes,
    country fixed to India), keywords (`companies.keywords` or derived), `url(path)` and
    `ogImage(projectSlug?)` → `/api/og?c=…&p=…` on the tenant origin.
  - Helpers: `locationLabel`, `addressLine`, `projectKindLabel`, `cleanText(text, max)`.
- `lib/seo/metadata.ts`
  - `buildMetadata(tenant, { title, description, path, keywords?, images?, ogProject?, absoluteTitle?, noIndex? })`
    → title (the `[company]` layout appends ` · legal name` via template unless `absoluteTitle`),
    canonical = `tenant.url(path)`, OpenGraph (locale `en_IN`) and Twitter `summary_large_image`;
    images default to the tenant OG card. `noIndex` sets `robots { index:false, follow:false }`.
  - `notFoundMetadata()` → "Not found" + noindex, for metadata of unresolvable company/project.
- `app/api/og/route.tsx` → `GET /api/og?c=<company>&p=<project>`; `next/og` `ImageResponse`
  1200×630, `runtime = 'nodejs'`. Project card: published project's name/kind, available count and
  cheapest `total_price` (shown as "Rs …" — the default font has no ₹ glyph). Otherwise a company
  card. Read failures degrade to a brand-only card.

## Data access
`getCompany` (React-cached, anon) and `createStaticClient()` reads of `projects` (filtered
`is_published`) and `units` (status, total_price). Anon RLS applies, so a paused tenant's project
card degrades to the company card; the company card itself is NOT gated by `company_is_active`
(companies are anon-readable).

## Invariants and gotchas
- No file-convention `opengraph-image.tsx` anywhere in the public tree: Next builds its URL from the
  internal path, the proxy prefixes it again, and the og:image 404s. `/api/*` is outside the proxy
  matcher, so `/api/og` works unchanged on every tenant host.
- Satori: never wrap card children in a fragment (it becomes a row-flex box); every element declares
  `display: flex`.
- `path` passed to `buildMetadata` is the PUBLIC path (`/aster-grove/plan`).
- Unit pages pass `noIndex: true`; company, project, documents, plan and map pages are indexable.
- There is no `sitemap.ts` or `robots.ts` anywhere in `web/app`.
- `export const size` / `contentType` in the route file are image-file conventions with no meaning
  in a route handler; the handler reads `request.url`, so do not count on its `revalidate = 300`.

## Entry points
`generateMetadata` in every page under `app/(public)/[company]/` and the layout; share crawlers
fetching `/api/og`.
