---
id: flows/public-page-render
type: flow
title: Public page render
summary: How a request to {slug}.xploresft.com/... becomes a statically generated tenant page — proxy rewrite, [company] layout, subscription gate, anon reads under RLS.
files:
  - web/proxy.ts
  - web/lib/tenant.ts
  - web/lib/company.ts
  - web/lib/supabase/server.ts
  - web/lib/queries.ts
  - web/app/(public)/[company]/layout.tsx
  - web/components/public/PublicShell.tsx
tables:
  - public.companies
  - public.company_subscriptions
  - public.projects
  - public.units
  - public.unit_shapes
  - public.project_documents
depends_on:
  - modules/proxy-and-tenancy
  - modules/public-site
  - modules/lib-supabase
  - modules/seo
  - modules/db-functions
updated: 2026-11-23
---

# Public page render

Example: `GET https://nava.xploresft.com/aster-grove/A-101`.

1. **Proxy** — `web/proxy.ts` `proxy()`. The matcher `/((?!api|_next|.*\..*).*)` skips `/api/*`,
   `/_next/*` and any path containing a dot. Order inside: admin hosts/paths → marketing host
   (`booksft.*` rewritten to `/booksft/...`) → legacy `/project/{slug}` 301 to `/{slug}` → tenant
   rewrite. `companySlugFromHost(host)` (`web/lib/tenant.ts`) takes the single label before
   `TENANT_ROOT_DOMAIN` (or before `.localhost`) when it is a valid, non-reserved slug, else
   `DEFAULT_COMPANY_SLUG`. The URL is REWRITTEN (not redirected) to `/nava/aster-grove/A-101`. An
   `/admin` path on a tenant host is rewritten to `/admin-not-available`.
2. **Route match** — `app/(public)/[company]/[project]/[identifier]/page.tsx` with
   `company=nava`. The static segments `plan`, `map`, `documents` win over `[identifier]`
   (`RESERVED_UNIT_SLUGS` + the `units_identifier_not_reserved` CHECK keep them unambiguous).
3. **Caching** — layout and every page export `revalidate = 300` and `generateStaticParams()`
   returning `[]`, so pages are generated on first request and served from the ISR cache for 5 min.
   Nothing reads `cookies()` or `searchParams`; nothing calls `revalidatePath`, so admin edits show
   up only when the 300 s window expires.
4. **Layout** — `[company]/layout.tsx` `CompanyLayout`:
   - `getCompany(slug)` (`web/lib/company.ts`, React `cache`, so the page's call is shared) →
     `getCompanyBySlug` with `createStaticClient()` (anon key, `persistSession:false`, no cookies).
     RLS `companies_anon_read` is `USING (true)`. Missing ⇒ `notFound()` — thrown in the layout, so
     Next renders the root `app/not-found.tsx`, not `[company]/not-found.tsx`.
   - `isCompanyActive(company.id)` → RPC `public.company_is_active(p_company)` (SECURITY DEFINER,
     anon-executable). SQL: `status = 'active'` of the company's `company_subscriptions` row, or
     `true` when there is no row. Only an explicit `false` pauses; errors return `true` (fail-open).
   - false ⇒ returns `<PausedSite companyName>` for the entire subtree (including `/plan`, `/map`).
   - `generateMetadata` sets `metadataBase` = tenant origin and title template `%s · legalName`.
5. **Page** — server component with `createStaticClient()`:
   `getProjectBySlug(db, company.id, slug)` → anon RLS `projects_anon_read`
   (`is_published AND company_is_active(company_id)`), so unpublished projects 404. Then the unit
   (`units_anon_read` → `project_is_public(project_id)`), RPCs `unit_effective_rate` /
   `unit_charges` (security invoker, so `charge_templates_anon_read` / `charge_overrides_anon_read`
   apply), floor, building, `unit_shapes` existence, `unit_images`, `unit_documents`.
   Every query is scoped by `company_id` or `project_id` explicitly as well as by RLS.
6. **Chrome** — the page wraps itself in `PublicShell` (header + footer, `listPublicProjects`
   React-cached). `/plan` and `/map` deliberately do not.
7. **Metadata** — `generateMetadata` → `buildMetadata` (`web/lib/seo/metadata.ts`): canonical and
   og:url on `https://{slug}.xploresft.com`, og:image `/api/og?c=…&p=…`.

## What anon can read (and cannot)
- Readable: `companies` (all rows, all columns), and for public projects only: `projects`,
  `blocks`, `phases`, `buildings`, `floors`, `units`, `unit_shapes`, `unit_images`,
  `unit_documents` rows, `project_documents` rows, `charge_templates`, `charge_overrides`,
  `map_decorators`; `landmarks` of an active company.
- Not readable: `company_subscriptions` (only via the boolean function), `enquiries`, `members`,
  `landlords`, `unit_landlords`, `activity_log`, `submission_events`, and objects in the private
  `documents` bucket.

## Failure cases
- Unknown slug → root 404. Unpublished/paused project → `notFound()` → tenant 404 page.
- Subscription `suspended` or `deleted` → `PausedSite`. Only `active` passes the gate. Note that
  `public.company_subscriptions` CHECK allows only `active | suspended | deleted`; the
  trialing/past_due/canceled set named in CLAUDE.md and in `PausedSite`'s comment belongs to the
  v1 `archive.company_subscriptions` table.
- Supabase error in the gate → site stays up (fail-open). Error in `getCompany` → treated as missing → 404.
- A unit identifier with a `.` → the proxy skips the request, no rewrite, Next 404.
