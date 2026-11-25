# Phase 6 — Live status and hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Office-unit status changes show live in every open 3D view; the database refuses out-of-step residential status
edits on office units; residential Inventory/Mapping pages are closed for office projects; public pages rebuild on office edits.

**Architecture:** `office_units` joins the `supabase_realtime` publication; a client hook per viewer collects status
overrides and a pure `applyLiveStatus` patches the scene (status + floor tallies). A `units` trigger refuses direct status
changes on office units unless fired by the office sync trigger. Office write actions also revalidate the project's
public route tree.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Vitest (node), Supabase Postgres + Realtime (live, via MCP).

**Spec:** `docs/superpowers/specs/2026-11-25-phase-6-live-status-design.md` (decisions L1–L8)

## Global Constraints

- Publish `office_units` ONLY (L1). Never add `units` or any lease table to `supabase_realtime`.
- Guard error code: `OFFICE:status_via_office`; sentence: `Change an office unit's status from the office screens.`
- Card copy when a unit closes with the form open (L8): `This unit is no longer open for enquiries.` — Send disabled, typing kept.
- Channel name `office-{projectId}`; filter `project_id=eq.{projectId}`; event `UPDATE` only (L5).
- Public rebuild: `revalidatePath('/{companySlug}/{projectSlug}', 'layout')` after every successful office editor/units write (L6, L7); lease actions unchanged.
- Public pages keep `revalidate = 300` + `generateStaticParams`; build must show them `●`.
- Live DB is production: the migration is applied with `apply_migration`; all checks run in DO blocks that always raise.
- Commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; no push.

## Review Focus

1. A realtime row for another project, or with an unknown/missing status → ignored (Task 2 `parseLiveRow` tests).
2. An override for a unit no longer in the scene → ignored, no crash (Task 2 `applyLiveStatus` test).
3. The staff page re-renders with a fresh server scene after a status-menu change while overrides are held → the newer server value wins (Task 3: overrides reset when the `scene` prop changes; browser check).
4. A residential project's status edits and office INSERT/sync paths keep working under the guard (Task 1 SQL checks).
5. A unit closing while its enquiry form is open keeps the typing and disables Send (Task 3 `cardEnquiryMode` test + browser check).

---

### Task 1: Realtime publication + status guard

**Files:**
- Create: `supabase/migrations/20261125120000_office_realtime_and_status_guard.sql`, `supabase/tests/office_phase6_checks.sql`
- Modify: `web/server/office/services/office-editor.service.ts` (SENTENCES), `web/server/office/services/office-units.service.test.ts`

**Interfaces:** Produces: DB error `OFFICE:status_via_office` (P0001) and its sentence via `readable()`.

- [ ] **Step 1: Failing test** in `office-units.service.test.ts`: `setUnitStatus` with repo reply `{ code: 'P0001', message: 'OFFICE:status_via_office' }` → `{ ok: false, error: "Change an office unit's status from the office screens." }`.
- [ ] **Step 2: Run** `pnpm vitest run server/office/services/office-units.service.test.ts` — Expected: FAIL (generic sentence).
- [ ] **Step 3: Add** `status_via_office` to `SENTENCES`. Run again — Expected: PASS.
- [ ] **Step 4: Migration** (header comment cites L1/L2): `alter publication supabase_realtime add table public.office_units;` and
  `private.units_guard_office_status()` (plpgsql, `set search_path to 'public','private','pg_temp'`) + trigger
  `units_guard_office_status BEFORE UPDATE OF status ON public.units FOR EACH ROW`: when `new.status is distinct from
  old.status and pg_trigger_depth() = 1 and exists (select 1 from projects where id = new.project_id and kind = 'managed_office')`
  → `raise exception 'OFFICE:status_via_office' using errcode = 'P0001'`. Apply via `mcp__xplore-supabase__apply_migration`.
- [ ] **Step 5: Checks file** `office_phase6_checks.sql` (DO block, always ends with `raise exception 'PHASE 6 CHECKS: …'`), run via `execute_sql`:
  1. publication tables = exactly `public.office_units`;
  2. as `postgres`: direct `update units set status='sold'` on a Manyata unit → refused with `OFFICE:status_via_office`;
  3. as `authenticated` with an editor member's claims (`set local role authenticated; select set_config('request.jwt.claims', …, true)`): bulk `update units set status` on two office units → refused;
  4. `update office_units set office_status='blocked'` on an office unit → `units.status` becomes `blocked` (sync still works);
  5. a residential unit's `units.status` update succeeds;
  6. updating an office unit's non-status column (e.g. `area_sqft`) is not refused by this trigger.
  Expected: `PHASE 6 CHECKS: all 6 passed`.
- [ ] **Step 6: Commit** `feat(office): realtime for office_units; database refuses out-of-step residential status on office units`.

### Task 2: Pure live-status rules

**Files:** Create `web/lib/office/live-status.ts`, `web/lib/office/live-status.test.ts`

**Interfaces:** Produces:
- `parseLiveRow(row: unknown, projectId: string): { unitId: string; status: OfficeStatus } | null`
- `applyLiveStatus(scene: Scene, overrides: Record<string, OfficeStatus>): Scene`

- [ ] **Step 1: Failing tests:**
  - `parseLiveRow({ unit_id: 'u1', project_id: 'p1', office_status: 'occupied' }, 'p1')` → `{ unitId: 'u1', status: 'occupied' }`; other project → `null`; `office_status: 'sold'` → `null`; missing `unit_id` → `null`; `null` row → `null`.
  - `applyLiveStatus`: override `{ u1: 'occupied' }` changes that unit's `status` and its floor's `tally` (available −1, occupied +1, total unchanged); other floors are the same objects; an unknown id is ignored; `{}` or a no-op override returns the same scene object.
- [ ] **Step 2: Run** `pnpm vitest run lib/office/live-status.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** using `floorTally` and `OFFICE_STATUSES` from `lib/office/status.ts`.
- [ ] **Step 4: Run** — Expected: PASS. **Commit** `feat(office): live-status rules (parse a realtime row, patch the scene)`.

### Task 3: Live viewer + card behaviour

**Files:**
- Create: `web/components/office/viewer/useOfficeLiveStatus.ts`
- Modify: `web/components/office/viewer/OfficeViewer.tsx`, `UnitCard.tsx`, `PublicOfficeShell.tsx`, `app/(admin)/admin/(dash)/projects/[id]/office/page.tsx`, `web/components/unit/EnquiryForm.tsx`, `web/lib/office/public-unit.ts`, `web/lib/office/public-unit.test.ts`

**Interfaces:**
- Consumes: `parseLiveRow`, `applyLiveStatus` (Task 2).
- Produces: `useOfficeLiveStatus(projectId: string | null, scene: Scene): Scene`; `OfficeViewer` prop `liveProjectId?: string | null`;
  `cardEnquiryMode(status: OfficeStatus, formOpen: boolean): 'button' | 'form' | 'form-closed' | 'closed'`; `EnquiryForm` prop `disabled?: boolean`.

- [ ] **Step 1: Failing tests** (`public-unit.test.ts`): `cardEnquiryMode('available', false) === 'button'`; `('notice', true) === 'form'`; `('occupied', true) === 'form-closed'`; `('reserved', false) === 'closed'`.
- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement**; run — Expected: PASS.
- [ ] **Step 4: Hook** — `createBrowserClient()`, channel/filter/event per Global Constraints; on each payload `parseLiveRow(payload.new, projectId)`; keep `Record<unitId, OfficeStatus>`; reset the map when `scene` changes (identity); return `applyLiveStatus(scene, overrides)` (memoised); `projectId === null` → no subscription, return `scene`; unsubscribe + `removeChannel` on unmount.
- [ ] **Step 5: Viewer** — `const live = useOfficeLiveStatus(liveProjectId ?? null, scene)` and use `live` everywhere the viewer used `scene` (render input, lookups, `viewForUnit`). Staff page passes `liveProjectId={project.id}`; `PublicOfficeShell` passes its `projectId` (still no `projectId`/`canSetStatus` to the viewer).
- [ ] **Step 6: Card** — `cardEnquiryMode(unit.status, asking)`: `button` → Enquire button; `form` → form; `form-closed` → form with `disabled`, plus `<p>This unit is no longer open for enquiries.</p>`; `closed` → existing closed line. `EnquiryForm` `disabled` disables its submit button only.
- [ ] **Step 7: Run** `pnpm vitest run`, `tsc --noEmit` — Expected: PASS. **Commit** `feat(office): live status in the 3D views; enquiry form survives a unit closing`.

### Task 4: Public rebuild on office edits

**Files:**
- Create: `web/server/office/actions/revalidate-public.ts`, `web/lib/office/public-path.ts`, `web/lib/office/public-path.test.ts`
- Modify: `web/server/office/repositories/office-units.repository.ts` (or a small new `office-public.repository.ts`), `web/server/office/actions/office-editor.actions.ts`, `office-units.actions.ts`

**Interfaces:** Produces `publicProjectPath(companySlug: string, projectSlug: string): string` (`'/acme/park'`) and
`revalidateOfficePublic(db, projectId): Promise<void>` (reads `projects.slug` + `companies.slug`, calls `revalidatePath(path, 'layout')`; silent on a missing row).

- [ ] **Step 1: Failing test**: `publicProjectPath('office-demo', 'manyata-tech-park') === '/office-demo/manyata-tech-park'`; slugs are used as stored (no encoding needed — both are `[a-z0-9-]`); an empty slug → throws.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement**; run — PASS.
- [ ] **Step 4: Wire** both `act()` wrappers: after a successful write, `await revalidateOfficePublic(db, input.projectId)` next to the existing admin `revalidatePath`. Lease actions unchanged.
- [ ] **Step 5: Run** `pnpm vitest run`, `tsc --noEmit` — PASS. **Commit** `feat(office): office edits rebuild the project's public pages`.

### Task 5: Close residential screens for office projects

**Files:** Modify `web/app/(admin)/admin/(dash)/projects/[id]/inventory/page.tsx`, `.../mapping/page.tsx`

- [ ] **Step 1:** After the project loads in each page: `if (project.kind === 'managed_office') redirect(\`/admin/projects/${project.id}\`)`.
- [ ] **Step 2: Run** `tsc --noEmit`, `pnpm vitest run` — PASS. **Commit** `feat(office): residential inventory and mapping redirect office projects`.

### Task 6: Docs, knowledge, build, browser check

**Files:** `CLAUDE.md` (realtime: `office_units` is the only published table; the guard; inventory/mapping closed for offices; public rebuild), `knowledge/` (office module, `public.office_units` + `public.units` table pages, `flows/office-public-view.md`, `flows/office-model-view.md`, `decisions/known-issues.md` #7), `docs/managed-office/` (Phase 6 done; decisions L1–L8 as 37+), mirror copy.

- [ ] **Step 1:** Update docs/knowledge; `node knowledge/check.mjs --strict` — Expected: 0 errors (new migration listed).
- [ ] **Step 2:** Stop any dev server of mine; `pnpm.cmd build` — public routes `●`.
- [ ] **Step 3:** Throwaway project (decision 34 pattern: SQL copy of Manyata C1, published only for the check). Run `pnpm start -p 3001` (production server, so on-demand rebuild is real).
- [ ] **Step 4: Browser check** (GIF `phase6_live_status.gif`): staff 3D view + public `/plan` side by side; status change from the staff card appears in the public view without reload (unit colour + floor bar); a fresh public load shows the new status at once; an open enquiry form on a unit switched to occupied keeps its text, shows the notice, Send disabled; `/admin/projects/{id}/inventory` and `/mapping` land on the office screen; an anonymous tab subscribed to a draft project gets no message (javascript_tool).
- [ ] **Step 5:** Unpublish + delete the throwaway project; verify 0 rows; Manyata unchanged.
- [ ] **Step 6: Commit** `docs(office): Phase 6 done — live status and hardening`.
