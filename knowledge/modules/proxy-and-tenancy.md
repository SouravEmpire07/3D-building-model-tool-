---
id: modules/proxy-and-tenancy
type: module
title: Proxy and tenancy
summary: proxy.ts host routing and the /admin gate, plus the pure host/slug rules, tenant resolution and the acting-company cookie helpers.
pattern: server
files: [web/proxy.ts, web/lib/tenant.ts, web/lib/company.ts, web/lib/acting-company.ts]
tables: [public.members, public.companies, public.projects]
depends_on: [modules/lib-supabase, modules/db-functions]
used_by: [modules/lib-auth, modules/public-site, modules/admin-shell, modules/admin-mapping, modules/marketing, modules/platform-console, modules/api-admin, modules/seo, flows/act-as-company, flows/admin-sign-in, flows/public-page-render, flows/password-reset, flows/subscription-lifecycle]
updated: 2026-11-23
---

# Proxy and tenancy

## Purpose
Decides, from the Host header, which app a request is for (platform admin, a company's admin, a
company's public site, the marketing site) and gates every `/admin/*` page. See
[multi-tenancy](../decisions/multi-tenancy.md).

## Key files
- `web/proxy.ts` — Next 16 proxy (not `middleware.ts`). Matcher `/((?!api|_next|.*\..*).*)`: API
  routes and any path with a dot are never seen. Order:
  1. admin host (`adminScopeFromHost` non-null, not bare localhost): `/` → `/admin`; `/admin*` →
     `guardAdmin`. Bare `localhost`/`127.0.0.1` + `/admin*` → `guardAdmin` at platform scope.
     `/admin*` on any other host → rewrite to `/admin-not-available` (no such page; it 404s).
  2. marketing host (`booksft.{root}` / `booksft.localhost`) → rewrite to `/booksft{path}`.
  3. `/project/{slug}…` → 301 to `/{slug}…`.
  4. everything else → rewrite to `/{companySlugFromHost(host)}{path}`.
- `guardAdmin` (session client built on request cookies): no user → only `/admin/login`; no
  ACTIVE `members` row → only `/admin/login`; `must_change_password` → only
  `/admin/change-password` (checked before every other redirect); company member on the wrong
  host → redirect to `{ownSlug}.admin.{root}/admin/projects`; `/admin/platform/**` only for staff
  on a platform host with NO acting cookie (else → `/admin/projects`); `/admin/login` and `/admin`
  → `/admin/platform` (staff, platform, not acting) or `/admin/projects`.
- `lib/tenant.ts` — PURE string logic (imported by the proxy): `TENANT_ROOT_DOMAIN` (env, default
  `xploresft.com`), default slug (env, `nava`), `RESERVED_COMPANY_SLUGS` (identical to the
  `companies_slug_reserved` CHECK), `RESERVED_PROJECT_SLUGS`, `RESERVED_UNIT_SLUGS`
  (`plan`,`map`,`documents`) + `isValidUnitIdentifier`, `isValidCompanySlug` (DNS label, ≤63),
  `isMarketingHost`, `adminScopeFromHost` (`admin.booksft.{root}` = platform; `{slug}.admin.{root}`
  and `admin.{slug}.{root}` = tenant; same for `localhost`), `platformAdminUrl`,
  `companySlugFromHost`.
- `lib/company.ts` — React-`cache()`d, cookie-free (`createStaticClient`): `getCompany(slug)`,
  `isCompanyActive(id)` → `rpc('company_is_active')`, FAIL-OPEN (error or null ⇒ true),
  `listPublicProjects(id)` (published slug+name).
- `lib/acting-company.ts` — server-only (`next/headers`): `ACTING_COMPANY_COOKIE =
  'bsft_acting_company'`, cookie options (httpOnly, lax, secure in prod, 12 h), `isUuid`,
  `readActingCompanyId()` (UUID or null — NOT an authorisation), `tenantHostSuffix`, `tenantUrls`
  (`{slug}.{suffix}` and `{slug}.admin.{suffix}/admin`; localhost port defaults to 3007).

## Invariants and gotchas
- The acting cookie name and UUID regex are DUPLICATED in `proxy.ts` because it cannot import a
  `next/headers` module; keep them in step with `lib/acting-company.ts`.
- The proxy treats any UUID-shaped acting cookie as "acting" for staff, even one naming a deleted
  company; `requireMember()` then finds no company and falls back to host scope.
- On a tenant admin host, a non-`/admin` path other than `/` falls through to the tenant rewrite,
  and `companySlugFromHost('x.admin.root')` returns the DEFAULT slug (multi-label) — so such hosts
  serve the default company's public pages.
- `/admin/change-password` is reachable by any active member (forced or not).
- `isCompanyActive` reads through an RPC because `company_subscriptions` is not anon-readable;
  the rpc name is cast `as never` because `Database.Functions` is empty in `types/db.ts`.
- The `RESERVED_COMPANY_SLUGS` list must match the DB CHECK; the create route also caps slugs at
  40 chars (`companies_slug_format`).

## Entry points
Every request except `/api`, `/_next`, and dotted paths. Flows:
[admin-sign-in](../flows/admin-sign-in.md), [act-as-company](../flows/act-as-company.md),
[public-page-render](../flows/public-page-render.md).
