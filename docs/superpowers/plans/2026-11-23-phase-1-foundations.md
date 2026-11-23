# Phase 1 — Managed-office Foundations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The database, types and entry points for a new "Managed office" project type: an operator can create an office draft project and land on an (empty) office manage screen, and the database already enforces who sees leases and who may change what.

**Architecture:** Two additive migrations applied straight to live (decision 24): enum labels, then side tables with RLS and triggers. All new office code follows the layered pattern (decision 20): client component → server action → service → repository. Pure helpers live in `web/lib/office/` and are unit-tested with Vitest. Database behaviour is proved by one SQL check script that runs inside a DO block and always ends in an exception, so nothing it does is ever committed.

**Tech Stack:** Next.js 16 App Router (server actions), React 19, TypeScript, Supabase Postgres 17 via the `xplore-supabase` MCP server, Vitest (new, dev-only), pnpm.

**Spec:** `docs/managed-office/03-implementation-plan.md` (Phase 1), `05-database-schema.md` (Migrations 1–2, access rules, triggers), `04-base-code-changes.md` (ten kind lists, CreateProject, manage-page branch), `02-architecture.md` §7 (layered), decisions 1–28 in `06-decisions-and-open-questions.md`.

## Global Constraints

- Migrations are additive only: no existing table, column, function or policy is altered (05 "How existing data stays safe").
- Migrations go straight to live (`etwzcmtqprtoczxdkxga`); every check runs in a transaction that is rolled back (decision 24).
- Never edit `supabase/migrations/20261123000000_baseline.sql`; each change is a new file.
- Enum labels exactly: `project_kind` + `managed_office`; `floor_kind` + `office`. New enums exactly: `office_status` (`available, reserved, occupied, notice, blocked`), `office_unit_type` (`whole_floor, part_floor, suite, open_seating`), `office_rent_basis` (`per_seat_month, per_sqft_month`), `office_fit_out` (`bare_shell, warm_shell, fitted, managed`).
- Tables and columns exactly as in 05 "Migration 2"; building/tower/floor fields are placeholders (decision 26).
- `office_leases` and `office_lease_documents`: no anon access of any kind, reads and writes need `private.can_write_project` (decision 13).
- `office_leases.unit_id` has no cascade: deleting a unit with a lease is refused (decision 25).
- Status mapping office → units: available→available, reserved→negotiation, occupied→booked, notice→booked, blocked→blocked.
- Office status colours: available `#22c55e`, reserved `#f59e0b`, occupied `#ef4444`, notice `#ef4444` + hatch, blocked `#9ca3af` (06 "Status colours").
- Realtime publication is NOT changed in this phase (owner decision deferred).
- `public.office_create_unit(...)` (05 "Creating a unit in one step") is NOT in this phase; it ships with unit drawing in Phase 4.
- Row types are `type` aliases, never `interface` (CLAUDE.md).
- Office code never writes to Supabase from the browser; residential code is not refactored.
- New migrations grant explicitly (do not rely on live's default privileges).
- No push to GitHub unless the owner says so in that message.

## Review Focus

1. A viewer saving a unit form that sends unchanged non-status fields along with a status change: must be allowed (guard compares values, not presence). Test: `viewer_status_with_unchanged_fields_ok` in Task 3.
2. A client sending another company's `project_id`/`company_id` when inserting an office row: ids are overwritten from the parent, and a parent the caller cannot see is refused. Test: `ownership_copied_from_parent` and `invisible_parent_refused` in Task 3.
3. Deleting the whole project that has leases: must succeed even though deleting one unit with a lease is refused. Test: `project_delete_with_leases_ok` in Task 3.
4. A lease without dates or seats (operator fills it in later): must save; only a known seat count over a known capacity is refused. Test: `lease_without_seats_or_dates_ok` in Task 3.
5. Double-submitting "Create project" for an office: the second must fail on the slug, and no orphan `projects` row without `office_projects` may be left by any failure. Test: `create_rolls_back_project_when_office_row_fails` in Task 4.

---

### Task 1: Tooling and office status helpers

**Files:**
- Modify: `web/package.json` (add `"test": "vitest run"`, devDependency `vitest`)
- Create: `web/vitest.config.ts` (node environment, alias `@` → `web/`)
- Create: `web/types/office.ts`
- Create: `web/lib/office/status.ts`
- Test: `web/lib/office/status.test.ts`

**Interfaces:**
- Produces (`types/office.ts`): `OfficeStatus`, `OfficeUnitType`, `OfficeRentBasis`, `OfficeFitOut` string unions (values from Global Constraints); row types `OfficeProject`, `OfficeBlock`, `OfficeBuilding`, `OfficeFloor`, `OfficeUnit`, `OfficeLease`, `OfficeLeaseDocument` mirroring 05 columns (`numeric` → `number | null`, dates → `string | null`, `text[]` → `string[] | null`).
- Produces (`lib/office/status.ts`): `OFFICE_STATUSES: OfficeStatus[]` (order as listed), `OFFICE_STATUS_LABEL: Record<OfficeStatus,string>` (`Available`, `Reserved`, `Occupied`, `Notice given`, `Blocked / fit-out`), `OFFICE_STATUS_COLOR: Record<OfficeStatus,string>`, `OFFICE_STATUS_HATCHED: Record<OfficeStatus,boolean>` (true only for `notice`), `OFFICE_TO_UNIT_STATUS: Record<OfficeStatus, UnitStatus>`.

- [ ] **Step 1:** `cd web && pnpm install`, then `pnpm typecheck`. Expected: exit 0 (baseline is clean before any change).
- [ ] **Step 2:** `pnpm add -D vitest`; add the `test` script and `vitest.config.ts`.
- [ ] **Step 3: Write the failing test** `status.test.ts`:
  - `maps every office status to the residential status 05 specifies` — expects exactly `{available:'available', reserved:'negotiation', occupied:'booked', notice:'booked', blocked:'blocked'}`.
  - `uses the locked palette` — each `OFFICE_STATUS_COLOR[s]` equals `STATUS_COLOR[OFFICE_TO_UNIT_STATUS[s]]` from `@/types/db`.
  - `hatches notice only` — `OFFICE_STATUSES.filter(s => OFFICE_STATUS_HATCHED[s])` equals `['notice']`.
- [ ] **Step 4:** `pnpm test`. Expected: FAIL (module not found).
- [ ] **Step 5:** Implement `types/office.ts` and `lib/office/status.ts`.
- [ ] **Step 6:** `pnpm test` → 3 passed; `pnpm typecheck` → exit 0.
- [ ] **Step 7: Commit** `chore(office): vitest, office types and status helpers`.

### Task 2: Migration 1 — enum labels, and the ten kind lists

**Files:**
- Create: `supabase/migrations/<recorded-version>_office_enum_labels.sql`
- Modify: `web/types/db.ts:12-13` (kinds), `FLOOR_KIND_LABEL` (add `office: 'Office'`; `FLOOR_KINDS` unchanged), `Database.public.Tables` (seven office tables via `Tbl<…>` from `types/office.ts`), `Database.public.Enums` (four office enums)
- Modify the nine other places in 04 "Registering the project type": `lib/limits.ts:44-48` (`managed_office: 'managed office'`), `lib/seo/site.ts:35-39` (`'Managed office'`), `app/(public)/[company]/[project]/[identifier]/page.tsx:33-37` (`'Office'`), `app/(admin)/admin/(dash)/company/page.tsx:11`, `components/admin/platform/record.ts:16-22`, `components/admin/platform/CreateCompany.tsx:36-40`, `app/api/admin/companies/route.ts:43`, `app/api/admin/companies/[id]/route.ts:22`, `app/(admin)/admin/(dash)/projects/[id]/page.tsx:26`, plus `app/(admin)/admin/(dash)/projects/page.tsx:11`. Admin label everywhere: `Managed office`.

**Interfaces:**
- Produces: `ProjectKind` includes `'managed_office'`; `FloorKind` includes `'office'`.

- [ ] **Step 1:** Read-only on live: `select enum_range(null::public.project_kind), enum_range(null::public.floor_kind);` Expected: no `managed_office`, no `office`.
- [ ] **Step 2:** Write the migration (two `alter type … add value if not exists` lines from 05); apply with `apply_migration` name `office_enum_labels`; read the recorded version with `list_migrations` and name the file `<version>_office_enum_labels.sql`.
- [ ] **Step 3:** Re-run Step 1's query. Expected: both labels present, at the end of each list.
- [ ] **Step 4:** Edit `types/db.ts` and the ten places; then `grep -rnE "'mixed'" web/app web/lib web/components` — every hit's list also contains `managed_office`.
- [ ] **Step 5:** `pnpm typecheck` → exit 0; `pnpm test` → passes.
- [ ] **Step 6: Commit** `feat(office): managed_office project kind and office floor kind`.

### Task 3: Migration 2 — office tables, access rules, triggers

**Files:**
- Create: `supabase/tests/office_phase1_checks.sql`
- Create: `supabase/migrations/<recorded-version>_office_tables.sql`

**Interfaces:**
- Produces (database): the seven tables and four enums from 05; functions `private.office_inherit_ownership()`, `private.office_units_before_write()`, `private.office_units_guard_viewer()`, `private.office_units_sync_unit_status()`, `private.office_leases_check_seats()`; RLS policies per 05 "Access rules".

Migration contents beyond the 05 SQL:
- `private.office_inherit_ownership()` — BEFORE INSERT OR UPDATE on all seven tables, SECURITY INVOKER, `search_path = public, private, pg_temp`. Branches on `TG_TABLE_NAME`: copies `company_id` (and `project_id` where the table has one) from the parent (`projects` / `blocks` / `buildings` / `floors` / `units` / `units` via `unit_id` / `office_leases` via `lease_id`). Parent not found (absent or hidden by RLS) → `raise exception … using errcode = '42501'`.
- `private.office_units_before_write()` — BEFORE UPDATE on `office_units`: stamp `status_changed_at` when `office_status` changes; always set `updated_at = now()`.
- `private.office_units_guard_viewer()` — BEFORE UPDATE on `office_units`, same shape as `private.units_guard_viewer`: return when `pg_trigger_depth() > 1` or `private.can_write_project(new.project_id)`; else refuse (errcode `42501`) if `to_jsonb(new)` minus `office_status`, `status_changed_at`, `updated_at` differs from the same of `old`.
- `private.office_units_sync_unit_status()` — AFTER INSERT OR UPDATE OF `office_status` on `office_units`: `update public.units set status = <mapping> where id = new.unit_id and status is distinct from <mapping>`.
- `private.office_leases_check_seats()` — BEFORE INSERT OR UPDATE on `office_leases`. Only when `new.seats` and the unit's `seat_capacity` are both non-null and the new lease is current: sum `seats` over the unit's other current leases + `new.seats` > capacity → refuse (errcode `23514`). "Current" = `(start_date is null or start_date <= current_date) and (end_date is null or end_date >= current_date)` (null start counts as current — conservative).
- `updated_at` on the other tables: existing `private.touch_updated_at()` BEFORE UPDATE.
- Grants: `revoke all on <seven tables> from anon, authenticated;` then `grant select` on the five public-safe tables to `anon`; `grant select, insert, update, delete` on all seven to `authenticated`; `grant all` to `service_role`. `alter table … enable row level security` on all seven.
- Policies: office_units exactly as 05; projects/blocks/buildings/floors: anon select `public.project_is_public(project_id)`, authenticated select `private.can_read_project(project_id)`, authenticated insert/update/delete `private.can_write_project(project_id)`; leases and lease documents: authenticated select/insert/update/delete `private.can_write_project(project_id)`, nothing for anon.

The check script is one `do $$ … $$` block run as `postgres`. It creates a throwaway auth user per role, a company, a member owner, an editor and a viewer (via `project_members`), an office project with block → building → floor → unit, then switches identity with `set_config('role', …, true)` and `set_config('request.jwt.claims', json_build_object('sub', <id>, 'role', <role>)::text, true)`, switching back to `postgres` between checks. Each failed check raises `CHECK FAILED: <name>`; the block always ends with `raise exception 'OFFICE PHASE 1: ALL % CHECKS PASSED', n;` so nothing is committed.

- [ ] **Step 1: Write the check script** with these named checks:
  - `owner_creates_office_draft` — as owner: insert `projects` (kind `managed_office`) and `office_projects` succeed.
  - `anon_reads_no_leases` / `viewer_reads_no_leases` — `count(*)` from `office_leases` is 0 for anon and for the viewer while one lease exists.
  - `editor_reads_leases` — editor sees 1.
  - `anon_reads_published_units_only` — anon sees the `office_units` row only after `projects.is_published = true`.
  - `viewer_rent_change_refused` — viewer `update office_units set asking_rent = …` raises `42501`.
  - `viewer_status_change_ok` and `viewer_status_with_unchanged_fields_ok` — viewer sets `office_status = 'occupied'`, then sends status plus the same `asking_rent`; both succeed.
  - `status_syncs_units` — after each of the five office statuses, `units.status` equals the mapping.
  - `ownership_copied_from_parent` — editor inserts an office row with a forged `company_id`; the stored value equals the parent's.
  - `invisible_parent_refused` — a member of another company inserting `office_units` for this unit raises `42501`.
  - `seat_capacity_enforced` — capacity 10, lease of 6 current, second current lease of 5 raises `23514`; a lease of 4 succeeds.
  - `lease_without_seats_or_dates_ok` — a lease with only `client_name` saves.
  - `unit_delete_with_lease_refused` — deleting the `units` row raises `23503`.
  - `project_delete_with_leases_ok` — deleting the project succeeds and leaves no `office_*` rows for it.
- [ ] **Step 2:** Run the script on live via `execute_sql`. Expected: error mentioning `office_leases` does not exist (red).
- [ ] **Step 3:** Write the migration; apply with `apply_migration` name `office_tables`; name the file with the recorded version.
- [ ] **Step 4:** Run the script again. Expected: the error text is exactly `OFFICE PHASE 1: ALL 15 CHECKS PASSED`.
- [ ] **Step 5:** Read-only on live: `select count(*) from public.office_units` and the same for the other six tables. Expected: all 0 (nothing committed by the checks).
- [ ] **Step 6:** Run `get_advisors` (security). Expected: no new warning naming an `office_*` table or function.
- [ ] **Step 7: Commit** `feat(office): office side tables, access rules and triggers`.

### Task 4: Layered create — repository, service, action

**Files:**
- Create: `web/server/office/repositories/office-projects.repository.ts`
- Create: `web/server/office/services/office-projects.service.ts`
- Create: `web/server/office/actions/office-projects.actions.ts`
- Test: `web/server/office/services/office-projects.service.test.ts`

**Interfaces:**
- Produces (repository): `type OfficeProjectsRepository = { insertProject(row: NewOfficeProjectRow): Promise<{ id: string } | RepoError>; insertOfficeProject(projectId: string): Promise<null | RepoError>; deleteProject(id: string): Promise<void>; getOfficeProject(projectId: string): Promise<OfficeProject | null> }`, `type RepoError = { code?: string; message: string }`, factory `officeProjectsRepository(db: SupabaseClient<Database>): OfficeProjectsRepository`. `insertOfficeProject` sends only `project_id` (the trigger fills `company_id`).
- Produces (service): `type CreateOfficeProjectInput = { companyId: string; name: string; slug: string; description: string; rera: string; lat: string; lng: string }`, `type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string }`, `createOfficeProject(repo, input): Promise<ActionResult<{ id: string }>>`, `getOfficeProject(repo, projectId): Promise<OfficeProject | null>`.
- Produces (action): `createOfficeProjectAction(input: CreateOfficeProjectInput): Promise<ActionResult<{ id: string }>>` (`'use server'`; signed-out caller → `{ ok:false, error:'Sign in again.' }`; builds the repository on `createServerClient()` so RLS applies to the caller).

Service rules: trim name (empty → `Give the project a name.`); slug = given or slugified name, must match `^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$`; slug in `RESERVED_PROJECT_SLUGS` → the same message CreateProject prints; lat/lng empty → null, else finite numbers; row defaults `kind:'managed_office'`, `identifier_pattern:'{building}-{floor}{number}'`, `is_published:false`, `map_view_enabled:false`. Error codes: `23505` → `Another project already lives at /<slug>. Give this one a different address.`; `42501` → `Your role cannot create projects here. Ask the company owner.` If `insertOfficeProject` fails, call `deleteProject(id)` and return its error.

- [ ] **Step 1: Write the failing tests** (fake in-memory repository):
  - `rejects an empty name`, `rejects a reserved slug`, `slugifies the name when slug is blank`.
  - `inserts with office defaults` — the row passed to `insertProject` has `kind:'managed_office'`, `map_view_enabled:false`, `is_published:false`, `identifier_pattern:'{building}-{floor}{number}'`.
  - `maps a duplicate slug to the address message` (repo returns `{code:'23505'}`).
  - `create_rolls_back_project_when_office_row_fails` — `insertOfficeProject` returns an error; `deleteProject` was called with the new id and the result is `ok:false`.
- [ ] **Step 2:** `pnpm test`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement the repository, service and action. Move `slugify` out of `CreateProject.tsx` into `web/lib/slug.ts` (`slugify(v: string): string`, same body) and import it from both places.
- [ ] **Step 4:** `pnpm test` → all pass; `pnpm typecheck` → exit 0.
- [ ] **Step 5: Commit** `feat(office): create office projects through action, service and repository`.

### Task 5: Managed-office tile and empty manage screen

**Files:**
- Modify: `web/components/admin/project/CreateProject.tsx` (`Kind` gains `'managed_office'`; `TYPES` gains `{ value:'managed_office', label:'Managed office', note:'Compounds, towers, floors and suites', ready:true }` before the Commercial tile, which stays disabled; `PATTERN.managed_office = '{building}-{floor}{number}'`; tile grid `sm:grid-cols-2`; on submit, `kind === 'managed_office'` calls `createOfficeProjectAction` instead of the browser insert and then routes to `/admin/projects/<id>` the same way)
- Modify: `web/app/(admin)/admin/(dash)/projects/[id]/page.tsx` (right after `if (!project) notFound();`: when `project.kind === 'managed_office'`, compute `projectRank(ctx, project)` and `return <OfficeManage project={project} rank={rank} officeProject={…} />`; residential code below is not edited)
- Create: `web/components/admin/office/OfficeManage.tsx` (server component)

**Interfaces:**
- Consumes: `getOfficeProject` (Task 4), `projectRank`, `CAN_WRITE_RANK` (`lib/admin.ts`), `OfficeProject` (Task 1).
- Produces: `OfficeManage({ project: Project; rank: number; officeProject: OfficeProject | null })`.

OfficeManage shows: back link to `/admin/projects`, project name, `Managed office` and `Draft`/`Live` badges, site scale (`officeProject.site_m_per_px` m per px), and a step list Site → Buildings → Towers → Floors → Units, each marked "Coming next". If `officeProject` is null: `This project is missing its office settings. Ask platform support.` Read-only for every rank; uses the existing `pj-*` classes, no new CSS.

- [ ] **Step 1:** Implement both edits and `OfficeManage.tsx`.
- [ ] **Step 2:** `pnpm typecheck` → exit 0; `pnpm test` → passes; `pnpm build` (dev server stopped) → succeeds, public routes still `●`.
- [ ] **Step 3:** `pnpm dev`; signed in as an owner: New project → Managed office tile → create → lands on the office manage screen; the project list shows `Managed office`; an existing apartment project's manage screen is unchanged. Then delete the test project.
- [ ] **Step 4: Commit** `feat(office): managed office tile and empty manage screen`.

### Task 6: Knowledge base and docs

**Files:**
- Create: `knowledge/modules/office.md` (`pattern: layered`; files: every new `web/server/office/**`, `web/lib/office/**`, `web/components/admin/office/**`, `web/types/office.ts`, `web/lib/slug.ts`)
- Create: `knowledge/tables/public.office_projects.md`, `…office_blocks.md`, `…office_buildings.md`, `…office_floors.md`, `…office_units.md`, `…office_leases.md`, `…office_lease_documents.md`
- Modify: `knowledge/modules/db-functions.md` (five new functions), `knowledge/flows/create-and-publish-project.md` (office branch), `knowledge/INDEX.md`, `knowledge/decisions/migrations-baseline.md` (note: `fingerprint.live.json` is the baseline snapshot; later migrations add to it)
- Modify: `docs/managed-office/03-implementation-plan.md` (tick Phase 1 checks with the date), `05-database-schema.md` (record the trigger names and the "null start date counts as current" rule), `README.md` status; copy all to `../managed-office-docs/`

- [ ] **Step 1:** Write and update the files above.
- [ ] **Step 2:** `node knowledge/check.mjs --strict`. Expected: 0 errors, 0 warnings, every source file covered.
- [ ] **Step 3:** Re-run `supabase/tests/office_phase1_checks.sql` once more. Expected: `OFFICE PHASE 1: ALL 15 CHECKS PASSED`.
- [ ] **Step 4: Commit** `docs(office): knowledge base and plan for Phase 1`; report to the owner and stop (no push without the owner's word).
