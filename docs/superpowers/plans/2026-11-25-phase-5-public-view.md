# Phase 5 — Managed-office public view Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A published managed-office project's public plan page shows the 3D model with public unit facts and a
per-unit enquiry form; landing, unit-URL and admin-enquiry surfaces follow; nothing staff-only reaches the public.

**Architecture:** `/{project}/plan` branches on `project.kind`; for offices the server builds the scene with the anon
static client (`getOfficeModel(…, { withPrivate: false })` → `buildScene`) and a `'use client'` shell renders
`OfficeViewer` with an `enquiry` prop (never `projectId`/`privateByUnit`). Enquiry rules are pure, unit-tested
functions; the route fetches rows and calls them.

**Tech Stack:** Next.js 16 App Router (ISR), React 19, TypeScript, Vitest (node), Supabase Postgres (live, via MCP).

**Spec:** `docs/superpowers/specs/2026-11-25-phase-5-public-view-design.md` (decisions P1–P11)

## Global Constraints

- Public pages keep `export const revalidate = 300` + `generateStaticParams()`; `pnpm build` must show `/[company]/[project]/plan` as `●`, never `ƒ`.
- Public reads use `createStaticClient()`; no `searchParams` in public server components (`?unit=` read with `useSearchParams()` inside `Suspense`).
- `next/dynamic` with `ssr: false` only inside a `'use client'` file.
- Never pass `projectId`, `canSetStatus` or `privateByUnit` to `OfficeViewer` on a public page.
- Enquiries open only for office status `available` or `notice` (P7). Card copy when closed: `Not open for enquiries right now.` Button copy: `Enquire about this unit`.
- `asking_deposit` stores whole months 0–36 (P8). Editor label: `Asking deposit (months of rent)`. Card: `6 months' rent` / `1 month's rent` / `None` for 0.
- Landing (P11): `Available now` and `Becoming available` (notice), each `N units · X sq ft`; primary button `Explore the 3D model`.
- Enquiry route: existing generic 400 body `{ error: 'Malformed request.' }` for every target refusal; rate limit, save-first and service-role rules unchanged.
- Office code layered client → server → repository; no new dependencies; no animation library.
- Never handle `SUPABASE_SERVICE_ROLE_KEY`: the owner adds it to `web/.env.local` (P9) before the enquiry browser check.
- Manyata stays a draft (P1). The browser check publishes a throwaway project only for the check, then unpublishes and deletes it.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push.

## Review Focus

1. An enquiry naming a unit of another (published) project or another company → refused (Task 2 tests).
2. A unit id sent with no project id, or a project id of a draft project → refused (Task 2 tests).
3. `?unit=` naming a unit that does not exist, has no shape, or sits on a basement level → viewer opens at the compound, no crash (Task 3 test on `viewForUnit`).
4. Pressing Escape while typing in the card's enquiry form → the card must not close and lose the typing (Task 3 step + browser check).
5. Switching from one unit to another while the form is open → the form closes and never carries the first unit's id (Task 3 step + browser check).

---

### Task 1: Deposit in months + deposit on the scene

**Files:**
- Create: `supabase/migrations/20261125100000_office_deposit_months.sql`
- Create: `web/lib/office/public-unit.ts`, `web/lib/office/public-unit.test.ts`
- Modify: `web/lib/office/scene.ts` (SceneUnit + mapping ~l.20–32, ~l.112), `web/lib/office/scene.test.ts`
- Modify: `web/server/office/services/office-units.service.ts:82`, `web/server/office/services/office-units.service.test.ts`
- Modify: `web/components/admin/office/editor/UnitEditor.tsx:138`

**Interfaces:**
- Produces: `SceneUnit.askingDeposit: number | null`; `depositLabel(months: number | null): string | null`;
  `isEnquiryOpen(status: OfficeStatus): boolean` (both in `lib/office/public-unit.ts`).

- [ ] **Step 1: Write failing tests**
  - `public-unit.test.ts`: `depositLabel(null) === null`; `depositLabel(0) === 'None'`; `depositLabel(1) === "1 month's rent"`; `depositLabel(6) === "6 months' rent"`. `isEnquiryOpen` true for `available`, `notice`; false for `reserved`, `occupied`, `blocked`.
  - `scene.test.ts`: a unit whose office row has `asking_deposit: 6` yields `askingDeposit: 6`; missing office row → `null`.
  - `office-units.service.test.ts`: `askingDeposit: 2.5` and `askingDeposit: 37` and `-1` → `fail('The deposit is a whole number of months, 0 to 36.')`; `askingDeposit: 36` and `null` pass.
- [ ] **Step 2: Run** `pnpm vitest run lib/office/public-unit.test.ts lib/office/scene.test.ts server/office/services/office-units.service.test.ts` — Expected: FAIL (module missing / property missing / no refusal).
- [ ] **Step 3: Implement.** `public-unit.ts` (pure, no imports beyond types). `scene.ts`: `askingDeposit: o?.asking_deposit ?? null`. Service: replace the deposit half of the `money()` check with a months check (integer, 0 ≤ n ≤ 36), message above; rent keeps `money()` and the message `'Rent is an amount of 0 or more.'`. Editor label `Asking deposit (months of rent)`, `inputMode="numeric"`.
- [ ] **Step 4: Migration** `office_units_asking_deposit_months`: `check (asking_deposit is null or (asking_deposit = trunc(asking_deposit) and asking_deposit between 0 and 36))`, with a header comment citing P8. Apply via `mcp__xplore-supabase__apply_migration` (no row has a deposit today — verified 25 Nov: 0 rows). Verify in a DO block that always raises: an update to `2.5` is refused with 23514.
- [ ] **Step 5: Run** the Step 2 command, then `pnpm vitest run` — Expected: all PASS.
- [ ] **Step 6: Commit** `feat(office): asking deposit in months of rent; deposit on the scene`.

### Task 2: Enquiry target rules + route wiring

**Files:**
- Create: `web/lib/enquiry-target.ts`, `web/lib/enquiry-target.test.ts`
- Modify: `web/app/api/enquiries/route.ts` (after the company check, before insert)

**Interfaces:**
- Consumes: `isEnquiryOpen` (Task 1).
- Produces:
  ```ts
  export type EnquiryTargetRows = {
    project: { id: string; company_id: string; kind: ProjectKind; is_public: boolean } | null;
    unit: { id: string; project_id: string; office_status: OfficeStatus | null } | null;
  };
  export function validateEnquiryTarget(
    req: { companyId: string; projectId: string | null; unitId: string | null },
    rows: EnquiryTargetRows,
  ): boolean;
  ```

- [ ] **Step 1: Write failing tests** (one `it` each, `true` = accepted):
  - no project, no unit → `true` (company-wide enquiry stays allowed).
  - unit without project → `false`.
  - project given, row `null` → `false`; `company_id` ≠ `companyId` → `false`; `is_public: false` → `false`.
  - residential project, unit given, row `null` → `false`; unit of another project → `false`; unit of this project (any status, `office_status: null`) → `true`.
  - managed-office project: unit `available` → `true`; `notice` → `true`; `reserved`/`occupied`/`blocked` → `false`; `office_status: null` → `false`.
  - managed-office project with no unit (project enquiry) → `true`.
- [ ] **Step 2: Run** `pnpm vitest run lib/enquiry-target.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `validateEnquiryTarget` exactly to those cases.
- [ ] **Step 4: Wire the route.** When `projectId` is set: read `projects` `id,company_id,kind` and `rpc('project_is_public', { p_project })`; when `unitId` is set: read `units` `id,project_id` and `office_units.office_status` (maybeSingle; null when not an office unit). Call `validateEnquiryTarget`; on `false` return the generic 400. Do the reads in parallel; never trust ids from the body for anything else.
- [ ] **Step 5: Run** `pnpm vitest run` and `.\node_modules\.bin\tsc.CMD --noEmit` — Expected: PASS, no type errors.
- [ ] **Step 6: Commit** `feat(enquiries): check the unit, project and company an enquiry names`; update `knowledge/` (enquiry flow page) in the same commit.

### Task 3: Public office viewer — enquiry in the card, deep link

**Files:**
- Modify: `web/lib/office/view-state.ts`, `web/lib/office/view-state.test.ts`
- Modify: `web/components/office/viewer/OfficeViewer.tsx`, `web/components/office/viewer/UnitCard.tsx`, `web/components/office/viewer/viewer.css`
- Create: `web/components/office/viewer/PublicOfficeShell.tsx`

**Interfaces:**
- Consumes: `depositLabel`, `isEnquiryOpen` (Task 1); `EnquiryForm` (`components/unit/EnquiryForm.tsx`, props `companyId, projectId, unitId, unitIdentifier`).
- Produces: `viewForUnit(scene: Scene, unitId: string): View | null`; `OfficeViewer` props `initialUnitId?: string | null`,
  `enquiry?: { companyId: string; projectId: string } | null`; `UnitCard` prop `enquiry?: { companyId: string; projectId: string } | null`;
  `PublicOfficeShell({ scene, companyId, projectId, projectSlug, projectName })` (default export, `'use client'`).

- [ ] **Step 1: Write failing tests** in `view-state.test.ts`: `viewForUnit` returns `{ kind: 'unit', towerId, floorId, unitId }` for a unit in the scene; `null` for an unknown id; `null` for `''`.
- [ ] **Step 2: Run** `pnpm vitest run lib/office/view-state.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `viewForUnit` (search towers → floors → units of the built scene, so basement/shape-less units naturally return `null`).
- [ ] **Step 4: Viewer.** First fit goes to `viewForUnit(scene, initialUnitId) ?? COMPOUND` (instant). Escape handler ignores events whose target is an `input`, `textarea` or `select`. Pass `enquiry` through to `UnitCard`; render `<UnitCard key={unit.id} …>` so a unit change resets the card's form state.
- [ ] **Step 5: Card.** Add `Asking deposit` row from `depositLabel`. When `enquiry` is set: if `isEnquiryOpen(unit.status)`, a button `Enquire about this unit` toggles `EnquiryForm` (with `unitId={unit.id}`, `unitIdentifier={unit.identifier}`) inside the card; else `<p>Not open for enquiries right now.</p>`. Card may widen and scroll while the form is open (`viewer.css`); the card must stay inside the viewport on a 390 px phone.
- [ ] **Step 6: Shell.** `PublicOfficeShell` reads `useSearchParams().get('unit')` inside a `Suspense` boundary and renders `OfficeViewer` with `initialUnitId`, `enquiry={{ companyId, projectId }}`, plus a link back to `/${projectSlug}` (`← {projectName}`) that does not overlap the breadcrumb.
- [ ] **Step 7: Run** `pnpm vitest run` and `tsc --noEmit` — Expected: PASS.
- [ ] **Step 8: Commit** `feat(office): public unit card — deposit, enquiry form, deep link`.

### Task 4: Public routes — plan page branch, unit-page redirect, landing page

**Files:**
- Create: `web/lib/office/availability.ts`, `web/lib/office/availability.test.ts`
- Modify: `web/app/(public)/[company]/[project]/plan/page.tsx`, `web/app/(public)/[company]/[project]/[identifier]/page.tsx`, `web/app/(public)/[company]/[project]/page.tsx`

**Interfaces:**
- Consumes: `PublicOfficeShell` (Task 3); `getOfficeModel`, `officeModelRepository`, `buildScene` (existing).
- Produces: `officeAvailability(model: Pick<OfficeModel, 'units' | 'officeUnits'>): { total: number; availableUnits: number; availableSqft: number; noticeUnits: number; noticeSqft: number }`.

- [ ] **Step 1: Write failing tests** in `availability.test.ts`: 2 available units (1,000 + 500 sq ft), 1 notice (700), 1 occupied, 1 unit with no office row → `{ total: 5, availableUnits: 2, availableSqft: 1500, noticeUnits: 1, noticeSqft: 700 }`; empty model → all zeros; sq ft rounded to whole numbers.
- [ ] **Step 2: Run** `pnpm vitest run lib/office/availability.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `officeAvailability`.
- [ ] **Step 4: Plan page.** After `project` loads: if `project.kind === 'managed_office'`, load the model with `officeModelRepository(db)` (static client) and `{ withPrivate: false }`, `buildScene`, and render `<main style={{ height: '100dvh' }} className="relative w-full overflow-hidden"><PublicOfficeShell … /></main>`; skip `getProjectBundle` and the plan-image preload on this path. Residential path unchanged byte-for-byte.
- [ ] **Step 5: Unit page.** After `loadUnit`: if `project.kind === 'managed_office'`, `redirect(\`/${project.slug}/plan?unit=${unit.id}\`)` (temporary, not `permanentRedirect`).
- [ ] **Step 6: Landing page.** For `managed_office`: stats `Units`, `Available now` (`N units · X sq ft`, green dot), `Becoming available` (notice, amber dot) from `officeAvailability` on the static-client model; no `Homes`/`From`. Explore tile 1 becomes `3D model` / `Explore the towers in 3D and open any floor or unit.`; hero gains a primary button `Explore the 3D model` → `/${project.slug}/plan`. Metadata description for offices: `${kind} … Live availability and asking rents for every office unit.` Residential unchanged.
- [ ] **Step 7: Run** `pnpm vitest run`, `tsc --noEmit` — Expected: PASS.
- [ ] **Step 8: Commit** `feat(office): public plan page, unit links and landing page for managed offices`.

### Task 5: Admin enquiry list shows the unit

**Files:**
- Modify: `web/app/(admin)/admin/(dash)/enquiries/page.tsx`, `web/components/admin/EnquiryList.tsx`

**Interfaces:**
- Produces: `EnquiryList` prop `unitName: Record<string, string>` (unit id → identifier).

- [ ] **Step 1:** Page reads `units` `id,identifier` `.in('id', <distinct unit_ids of the loaded enquiries>)` (skip when none) with the member's server client; builds `unitName`.
- [ ] **Step 2:** List prints ` · {identifier}` (mono) after the project name when `e.unit_id` is set; `Unit removed` when the id has no row. No other change.
- [ ] **Step 3: Run** `tsc --noEmit`, `pnpm vitest run` — Expected: PASS.
- [ ] **Step 4: Commit** `feat(admin): enquiry list names the unit`.

### Task 6: Docs, knowledge, build and browser check

**Files:** `docs/managed-office/*` (phase 5 marked done; P1–P11 into `06-decisions-and-open-questions.md`), `knowledge/` (office module, public routes, enquiry flow), mirror copy to `../managed-office-docs/`.

- [ ] **Step 1:** Update docs and knowledge; `node knowledge/check.mjs --strict` — Expected: `0 errors, 0 warnings`.
- [ ] **Step 2:** With no dev server running, `pnpm.cmd build` — Expected: `/[company]/[project]/plan`, `/[company]/[project]` and `/[company]/[project]/[identifier]` all `●`.
- [ ] **Step 3: Test project (P1).** Ask the owner to add `SUPABASE_SERVICE_ROLE_KEY` to `web/.env.local` and confirm. In the signed-in admin, create a managed-office project `Phase 5 check` in `office-demo`: one tower (preset), 3 floors, units: one available (deposit 6, asking rent set), one notice (available-from set), one occupied with a lease. Publish it only for the check.
- [ ] **Step 4: Browser check** at `office-demo.localhost:3000/<slug>` and `/plan` (record a GIF):
  - model, status colours, asking rent, `6 months' rent`, available-from shown; occupied unit says `Not open for enquiries right now.`
  - network panel and page HTML contain no client name, `seatsOccupied`, `Staff only` or lease fields.
  - send an enquiry from the available unit → it appears in Admin → Enquiries with the unit's name.
  - a crafted POST naming a unit of another company's project → 400 (curl).
  - `/<slug>/<unit identifier>` lands on the plan with that card open; Escape while typing keeps the card open.
  - a residential project's `/plan` looks and behaves as before.
- [ ] **Step 5:** Unpublish and delete `Phase 5 check` (and its enquiries) via SQL; verify 0 rows remain.
- [ ] **Step 6: Commit** `docs(office): Phase 5 done — public view`.
