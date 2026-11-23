---
id: modules/lib-supabase
type: module
title: Supabase clients, shared queries and DB types
summary: The three Supabase clients (static, server, browser), the shared read helpers including ProjectBundle, and the hand-written Database types.
pattern: server
files: [web/lib/supabase/, web/lib/queries.ts, web/types/db.ts]
tables: [public.companies, public.projects, public.units, public.buildings, public.floors, public.unit_shapes, public.project_documents, public.unit_images, public.unit_documents]
used_by: [modules/lib-auth, modules/proxy-and-tenancy, modules/api-admin, modules/api-public, modules/platform-console, modules/public-site, modules/site-plan-viewer, modules/project-map, modules/admin-projects, modules/admin-structure, modules/admin-inventory, modules/admin-mapping, modules/admin-company, modules/admin-shell, modules/uploads, modules/seo, modules/office]
updated: 2026-11-23
---

# Supabase clients, shared queries and DB types

## The three clients (plus the one that is not here)
| Factory | File | Key | Session | Use it for |
|---|---|---|---|---|
| `createStaticClient()` | `lib/supabase/server.ts` | anon | none (`persistSession:false`, no cookies) | cacheable public Server Components, `lib/company.ts`, `/api/og`. Reading `cookies()` would make a route dynamic, so static pages must use this. Anon RLS applies. |
| `createServerClient()` (async) | `lib/supabase/server.ts` | anon | the request's auth cookies (`@supabase/ssr`) | admin Server Components, `requireMember()`, every API route's caller check. `setAll` swallows the error thrown in Server Components (cookies read-only). |
| `createBrowserClient()` | `lib/supabase/client.ts` | anon | browser cookies | client components: admin CRUD in the `old` pattern, sign-in/out, `uploadToSignedUrl`. |
| service role (inline) | each API route / 2 platform pages | service-role key | none | only after the caller is proven; there is NO shared factory — every route builds `createClient(URL, SUPABASE_SERVICE_ROLE_KEY, {autoRefreshToken:false, persistSession:false})`. |

`proxy.ts` builds its own `@supabase/ssr` client on the request/response cookies. See
[data-access-patterns](../decisions/data-access-patterns.md).

## `lib/queries.ts`
- `PROJECT_COLUMNS`, `UNIT_COLUMNS` — the only place column lists live for project/unit reads.
- `getCompanyBySlug`, `listProjects`, `getProjectBySlug`, `listUnitsForProject` (limit 5000),
  `getProjectDocuments`, `availability`, `cheapestPrice`, `projectGalleryImages` (tolerant JSONB
  parse of `projects.tile_images`).
- `getProjectBundle(db, project)` → `ProjectBundle { project, buildings (each with floors sorted
  by level), units (limit 5000), shapes }`. Shapes are fetched per COMPANY (limit 10000) and
  filtered to the project's unit ids, because `unit_shapes` has no `project_id`. Used by the
  public plan and map pages and the admin project + mapping pages. Every caller passes the client,
  so the same helper runs under anon (public) or a session (admin) RLS.
- `getUnitImages`, `getUnitDocuments` — via an UNTYPED anon client.

## `types/db.ts`
Hand-written (header still cites the pre-baseline `20260903000001_v2_foundation.sql`; the
baseline is now the truth). Exports enum unions + arrays (`UNIT_STATUSES`, `SUBSCRIPTION_STATUSES =
active|suspended|deleted`, `CONTRACT_PERIODS`, `SAAS_LEAD_STATUSES`), `STATUS_COLOR`/`STATUS_LABEL`,
row types, and `Database` with `Tbl<R> = {Row: R; Insert/Update: Partial<R>}`.

## Invariants and gotchas
- Row types MUST be `type` aliases, never `interface`: an interface has no implicit index
  signature and supabase-js generics collapse to `never`. (The `interface`s in `queries.ts` —
  `ProjectBundle`, `BuildingWithFloors`, `FloorWithCounts` — are not used as table rows.)
- `Database.Functions` and `Views` are empty, so every `rpc()` call is cast or made on an untyped
  client. `Database.Tables` omits `health_runs`, `job_runs`, `landlords`, `unit_landlords`,
  `map_decorators`, `ru_turns`; typed code cannot query them.
- The comment in `queries.ts` saying `unit_images`/`unit_documents` are missing from `Database`
  is stale — both are declared now, so the untyped client and the duplicate `UnitImage` /
  `UnitDocument` types in `queries.ts` are redundant.
- `FloorWithCounts` (`queries.ts:29`) has no references (dead).
- Never import the service-role key into client code; it appears only under `app/api/` and the
  two `(platform)` server pages.

## Entry points
Imported everywhere data is read; no routes of its own.
