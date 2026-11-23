---
id: modules/office
type: module
title: Managed office (layered)
summary: The managed-office project type — types, status helpers, and the first screen-to-action-to-service-to-repository code in the app. Phase 1: create a draft and an empty manage screen.
pattern: layered
files:
  - web/types/office.ts
  - web/lib/office/
  - web/lib/slug.ts
  - web/server/office/
  - web/components/admin/office/
  - web/vitest.config.ts
  - supabase/tests/office_phase1_checks.sql
  - supabase/migrations/20261123112820_office_review_fixes.sql
tables: [public.office_projects, public.office_blocks, public.office_buildings, public.office_floors, public.office_units, public.office_leases, public.office_lease_documents, public.projects]
depends_on: [decisions/data-access-patterns, modules/db-functions, modules/lib-auth, modules/lib-supabase]
used_by: [flows/create-and-publish-project, modules/admin-projects]
updated: 2026-11-23
---

# Managed office

Plan and decisions: `docs/managed-office/` (phases 0–6). Phase 1 (23 Nov 2026) built the
foundations; the viewer, editor and public page come in later phases.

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

## Data access
- Create: `CreateProject` (office tile) → `safeAction(createOfficeProjectAction)` → service →
  repository → `rpc('office_create_project')` → `projects` + `office_projects` atomically.
- Read: `projects/[id]/page.tsx` → `getOfficeProject` → repository → `office_projects`.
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
