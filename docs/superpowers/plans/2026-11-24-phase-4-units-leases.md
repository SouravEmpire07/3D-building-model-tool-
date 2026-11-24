# Phase 4 — Managed-office Units, Status and Leases Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Editors draw units on floor plans (whole floor, split into N, suites) and manage their details and leases with documents; viewers and up set status from the editor or the 3D unit card, with lease-based suggestions and mismatch flags for editors.

**Architecture:** Same shape as Phase 3: multi-row writes are SECURITY INVOKER database functions with an explicit write check, called through repository → service → action; pure rules (status advice, unit names, floor splitting) in `web/lib/office/` under Vitest. Lease documents live in a new private bucket whose storage policies allow only editors of the project in the file path; the caller's own session signs uploads and downloads.

**Tech Stack:** Next.js 16, plain SVG (ShapePad from Phase 3), Vitest, Supabase Postgres + Storage via `xplore-supabase` MCP, Chrome extension for the browser check.

**Spec:** `docs/superpowers/specs/2026-11-24-phase-4-units-leases-design.md` (approved 24 Nov 2026; decisions E1–E11). Background: `docs/managed-office/05-database-schema.md`, decisions 12, 13, 25 in `06-decisions-and-open-questions.md`; Phase 3 design and functions (`supabase/migrations/20261124120000_office_editor_site.sql`, `20261124121000_office_editor_towers.sql`).

## Global Constraints

- No new dependency; layered office code (decision 20); Supabase only in repository files, on the request client; never the service-role key (lease documents included).
- Function conventions (Phase 3): `security invoker`, `set search_path to 'public','private','pg_temp'`, first line `perform private.office_require_write(<project>)`, refusals `raise exception 'OFFICE:<code>' using errcode = 'P0001'`, revoke from public/anon/authenticated then grant to authenticated, service_role.
- Plain single-row writes add `.select(<key>)` and treat zero rows as `Your role cannot edit this project.` (Phase 3 review).
- Status values exactly `available | reserved | occupied | notice | blocked`; viewers (rank 1) may change `office_status` only (existing guard); leases, clients, rents and documents only for rank ≥ 2 (`CAN_WRITE_RANK`), never in the scene, never public.
- Unit names `CODE-FFNN` (E5): `CODE` = tower code (1–8 letters/digits); `FF` = two-digit level (`00` ground, `01`…; basements `B1`, `B2`…); `NN` = two-digit unit number. Stored in `units.number`; office projects use identifier pattern `{number}`.
- Area (E9): `units.area_sqft` = drawn area (sq ft, rounded to whole) while `office_units.area_is_typed` is false; typed area is never overwritten. 1 m² = 10.7639 sq ft.
- Current lease = no start or start ≤ today, and no end or end ≥ today (Phase 2 rule).
- Lease documents: bucket `lease-documents`, private, mime `application/pdf|image/png|image/jpeg|image/webp`, 50 MB; path `{companyId}/{projectId}/{leaseId}/{uniqueName}`; signed download link lives 300 s.
- The Manyata demo's unit names, areas, statuses and leases must not change.
- Migrations straight to live; checks in one DO block that always raises at the end (decision 24).
- No push to GitHub unless the owner says so in that message.

## Review Focus

1. Raising a lease's seats (new or edited lease) above the unit's free seats → refused with the database's sentence, nothing saved. SQL check `seat cap holds on edit` (Task 2) and service test `passes the seat-check sentence through` (Task 4).
2. Deleting a unit that has leases → refused (`OFFICE:has_leases`), unit and leases intact. SQL check `unit delete refused with leases` (Task 1).
3. A viewer, another company's member or a signed-out caller reading a lease document — via the route OR straight from storage → refused. SQL checks `viewer cannot read lease file`, `other company cannot read lease file`, `anon cannot read lease file` (Task 2); route test in the browser check (Task 8).
4. Creating units on a tower with no code → refused with a sentence pointing to the tower's Code field. SQL check `units need a tower code` (Task 1), service test `explains a missing tower code` (Task 4).
5. A typed area survives a corner edit and a scale change while a drawn area follows them; the Manyata demo's names and areas are untouched. SQL checks `typed area kept`, `drawn area follows scale`, `manyata unchanged` (Task 1).

---

### Task 1: Migration C — names, areas and unit functions

**Files:**
- Create: `supabase/migrations/20261124140000_office_units.sql`, `supabase/tests/office_phase4_checks.sql` (unit section)
- Modify: `web/types/office.ts` (`OfficeBuilding.code: string | null`, `OfficeUnit.area_is_typed: boolean`), `web/types/db.ts` (Functions)

**Interfaces:**
- Produces:
  - columns `office_buildings.code text check (code ~ '^[A-Za-z0-9]{1,8}$')` + unique index on `(project_id, upper(code)) where code is not null`; `office_units.area_is_typed boolean not null default false`.
  - Manyata backfill (by slug `manyata-tech-park` + company `office-demo`): `office_buildings.code` = the prefix before `-` of that tower's unit numbers (towers without units: left null); `area_is_typed = true` for its units.
  - `office_create_project` pattern → `'{number}'`; existing `managed_office` projects with no units → pattern `'{number}'`.
  - `private.office_unit_name(p_code text, p_level int, p_nn text) returns text` — `CODE-FFNN` per Global Constraints.
  - `private.office_recompute_area(p_floor uuid)` — for every unit on the floor with `area_is_typed = false` and a shape on that floor: `area_sqft = round(shoelace(px) × (bbox_w·k/plan_w) × (bbox_h·k/plan_h) × 10.7639)`, minimum 1. `office_refit_plan` (Phase 3) is replaced so it ALWAYS ends with this call (also for floors with a plan image, whose units stretch).
  - `public.office_create_units(p_floor uuid, p_units jsonb) returns uuid[]` — items `{nn, polygon, unit_type, seat_capacity}`; `OFFICE:needs_code` when the tower has no code; `OFFICE:bad_outline` (< 3 points); `OFFICE:duplicate_unit` on a name clash; inserts `units` (number = full name, area computed as above), `office_units` (type, capacity), `unit_shapes` (`is_primary = true`).
  - `public.office_update_unit_shape(p_unit uuid, p_polygon jsonb) returns void` — replaces the primary shape on the unit's floor; recomputes area unless typed.
  - `public.office_rename_unit(p_unit uuid, p_nn text) returns void` — `NN` must be 1–4 letters/digits; duplicate → `OFFICE:duplicate_unit`.
  - `public.office_delete_unit(p_unit uuid) returns void` — `OFFICE:has_leases` when any `office_leases` row has this unit.
  - `public.office_set_tower_code(p_building uuid, p_code text) returns void` — sets the code, renames every unit of the tower (`CODE` part replaced); clash → `OFFICE:duplicate_code`.

- [ ] **Step 1: Failing checks** (new file, setup copied from `office_phase3_checks.sql`: company `zz-office-p4`, owner/editor/viewer, a grid project at 0.1 m/px, one tower 20 × 30 m created with `office_create_tower`): `units need a tower code`; `tower code set` (code `T1`); `whole floor unit named` (level 3, nn `01` → number `T1-0301`, area = 600 m² × 10.7639 = 6458 sq ft ±1); `two suites` (two halves of level 4 → `T1-0401`, `T1-0402`, 3229 each ±1); `duplicate refused`; `rename unit` (`01` → `05` → `T1-0305`); `tower code renames units` (`T1` → `A1` → `A1-0305`); `drawn area follows scale` (`office_set_scale(…, 0.2)` → area × 4); `typed area kept` (set `area_is_typed`, area 9999, corner edit + scale change → still 9999); `unit delete refused with leases` (insert a lease as editor, delete → `OFFICE:has_leases`); `unit delete works without leases`; `viewer cannot create units`; `manyata unchanged` (as postgres: count of Manyata units whose identifier ≠ number is 0, and every Manyata tower with units has a code equal to its units' prefix).
- [ ] **Step 2:** Run → fails (functions missing).
- [ ] **Step 3:** Write and apply the migration (`office_units`); add TS types.
- [ ] **Step 4:** Checks → `OFFICE PHASE 4: ALL … CHECKS PASSED`; re-run the Phase 3 checks file (refit changed) → still 21 passed; typecheck; security advisors no new findings.
- [ ] **Step 5: Commit** `feat(office): unit functions, tower codes and drawn/typed areas`.

### Task 2: Migration D — lease documents storage

**Files:**
- Create: `supabase/migrations/20261124141000_office_lease_documents_storage.sql`
- Modify: `supabase/tests/office_phase4_checks.sql` (storage + lease section), `web/lib/storage.ts` (`BUCKETS.leaseDocuments = 'lease-documents'`, its mime and size entries, `leaseDocPath(companyId, projectId, leaseId, name)`)

**Interfaces:**
- Produces: bucket row in `storage.buckets` (`id = name = 'lease-documents'`, `public = false`, `file_size_limit = 52428800`, allowed mime types as Global Constraints); `private.lease_doc_project(p_name text) returns uuid` — the project id when the path is `{company}/{project}/…` with valid uuids AND the project belongs to that company, else null; storage policies on `storage.objects` for `authenticated`: `lease_docs_select`, `lease_docs_insert`, `lease_docs_delete` with `bucket_id = 'lease-documents' and private.can_write_project(private.lease_doc_project(name))`. No anon policy; the existing `storage_v2_*` policies do not list this bucket.

- [ ] **Step 1: Failing checks** (as postgres insert `storage.objects` rows directly for the probe, then switch identities): `editor can read lease file`; `viewer cannot read lease file`; `other company cannot read lease file` (a member of a second company); `anon cannot read lease file`; `editor cannot write into another project's folder`; `seat cap holds on edit` (unit capacity 10, lease 6, second lease 5 → refused with text starting `This lease needs`; first lease raised to 11 → refused).
- [ ] **Step 2:** Run → storage checks fail (no bucket/policies).
- [ ] **Step 3:** Write and apply the migration (`office_lease_documents_storage`); add the storage helpers.
- [ ] **Step 4:** All Phase 4 checks pass; typecheck; advisors clean.
- [ ] **Step 5: Commit** `feat(office): private lease-documents storage`.

### Task 3: Pure rules — status advice, unit names, floor splitting

**Files:**
- Create: `web/lib/office/status-advice.ts`, `web/lib/office/units.ts` (+ tests `status-advice.test.ts`, `units.test.ts`)

**Interfaces:**
- Consumes: `Pt`, `bbox`, `splitPolygonX`, `polygonArea` (`geometry.ts`).
- Produces:
  - `isCurrentLease(l: Pick<OfficeLease,'start_date'|'end_date'>, today: string): boolean`; `type Advice = { suggest: OfficeStatus; reason: string; mismatch: boolean } | null`; `statusAdvice(status: OfficeStatus, seatCapacity: number | null, leases: Pick<OfficeLease,'start_date'|'end_date'|'seats'|'notice_given_on'>[], today: string): Advice` — rules exactly as the spec's list (E10); `mismatch` true for every non-null advice except Reserved-for-a-future-lease.
  - `unitName(code: string, level: number, nn: string): string` (`T1`, 3, `01` → `T1-0301`; 0 → `T1-0001`; −1 → `T1-B101`); `nextUnitNumber(taken: string[], code: string, level: number): string` (smallest free two-digit `NN` on that floor).
  - `outlineToPlan(ringSitePx: Pt[], planW: number, planH: number): Pt[]` (site-px ring → floor-plan px over its bbox); `splitFloor(planRing: Pt[], n: number): Pt[][]` — n equal-width parts across the longer side of the ring's bbox (vertical cuts when wider than tall, horizontal when taller), via `splitPolygonX` (transposing for horizontal).

- [ ] **Step 1: Failing tests:** advice — notice given (status occupied, current lease with `notice_given_on`) → Notice given; full lease (capacity 10, seats 10, status available) → Occupied, mismatch; partial (6 of 10) → null; capacity null + current lease → Occupied; future lease only, status available → Reserved, not mismatch; no lease, status occupied → Available, mismatch; ended lease only, status available → null. Names — the three examples; `nextUnitNumber(['T1-0301','T1-0302'],'T1',3)` → `03`, with `T1-0302` only → `01`. Floor — `outlineToPlan` of a 200 × 300 px ring at (100,50) onto 200 × 300 plan → ring from (0,0) to (200,300); `splitFloor` of a 300 × 100 rect into 3 → three 100 × 100 parts; of a 100 × 300 rect into 2 → two 100 × 150 parts (horizontal cut); areas sum to the whole.
- [ ] **Step 2:** `cd web && pnpm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests + typecheck pass.
- [ ] **Step 5: Commit** `feat(office): status advice, unit names and floor splitting`.

### Task 4: Units and leases server code (layered)

**Files:**
- Create: `web/server/office/repositories/office-units.repository.ts`, `web/server/office/services/office-units.service.ts` (+ test), `web/server/office/actions/office-units.actions.ts`, `web/server/office/repositories/office-leases.repository.ts`, `web/server/office/services/office-leases.service.ts` (+ test), `web/server/office/actions/office-leases.actions.ts`
- Modify: `web/server/office/services/office-editor.service.ts` (export `readable` gains `needs_code`, `duplicate_unit`, `duplicate_code`, `has_leases` sentences), `web/server/office/repositories/office-editor.repository.ts` (`updateTower` unchanged; code goes through the new function)

**Interfaces:**
- Consumes: Task 1–2 functions and bucket; Task 3 `unitName`, `nextUnitNumber`; `readable`, `RepoError`, `isRepoError`, `ActionResult`.
- Produces — services (each `(repo, input) → ActionResult<T>`, every input carries `projectId`):
  - units: `createUnits({projectId, floorId, units: {nn, polygon: Pt[] /* plan px */, unitType, seatCapacity}[]})` → `{ids}`; `updateUnitShape({projectId, unitId, polygon})`; `renameUnit({projectId, unitId, nn})`; `deleteUnit({projectId, unitId})`; `setTowerCode({projectId, buildingId, code})`; `saveUnitDetails({projectId, unitId, unitType, seatCapacity, cabins, meetingRooms, fitOut, askingRent, askingRentBasis, askingDeposit, availableFrom, typedAreaSqft /* null = use drawn */})`; `setUnitStatus({projectId, unitId, status})`.
  - leases: `saveLease({projectId, unitId, leaseId?: string, clientName, contactName, contactPhone, contactEmail, seats, startDate, endDate, lockInUntil, noticePeriodDays, noticeGivenOn, rentAmount, rentBasis, depositAmount, notes})` → `{id}`; `endLease({projectId, leaseId, endDate})`; `deleteLease({projectId, leaseId})`; `prepareDocumentUpload({projectId, companyId, leaseId, fileName, contentType, size})` → `{path, token}` (session-signed upload URL; mime/size checked first); `addDocument({projectId, leaseId, path, displayName})`; `deleteDocument({projectId, documentId})` (removes the storage object, then the row).
  - reads (repository): `listLeases(projectId)` exists; add `listLeaseDocuments(projectId): OfficeLeaseDocument[]` (paged, ordered by id).
  - Rules: names trimmed 1–120; email shape if given; seats/cabins/rooms integers ≥ 0; money ≥ 0; dates `YYYY-MM-DD`; end ≥ start; lock-in ≥ start; `typedAreaSqft` > 0 or null; status in the five values; `nn` 1–4 letters/digits; code 1–8 letters/digits; polygons pass `outlineProblem`. The seat-check error text (starts `This lease needs`) passes through unchanged.
  - Actions: one per service function (`<name>Action`), same wrapper as Phase 3 (`act`); `setUnitStatusAction` revalidates `/admin/projects/{id}` so the 3D page and editor refresh.

- [ ] **Step 1: Failing tests** (fake repos): `explains a missing tower code`; `refuses an end date before the start`; `refuses a bad email`; `passes the seat-check sentence through` (repo error `This lease needs 5 seat(s) but only 4 of 10 are free.` → same text); `refuses an unknown status`; `treats zero rows as no permission` (status update returns 0 rows → `Your role cannot edit this project.`); `refuses a lease file of the wrong type` (text/plain); `sets typed area or clears it` (repo receives `area_is_typed` true with the number, false with null).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement repositories, services, actions.
- [ ] **Step 4:** Tests + typecheck pass.
- [ ] **Step 5: Commit** `feat(office): units and leases actions, services and repositories`.

### Task 5: Lease document link

**Files:**
- Create: `web/app/api/admin/office-docs/[id]/route.ts`

**Interfaces:**
- Consumes: `createServerClient`; `BUCKETS.leaseDocuments`.
- Produces: `GET` → caller's session reads `office_lease_documents` by id (RLS: editors only) → none / signed out → `404 Not found` (no detail); else `createSignedUrl(file_path, 300)` with the same session → `302` to it; `Cache-Control: no-store`. The route never uses the service-role key and re-checks nothing beyond RLS + storage policy (both already editor-only).

- [ ] **Step 1:** No route test harness in the repo; the behaviour is pinned by Task 2's storage checks and the Task 8 browser/curl check. Ledger the ruling.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Typecheck; build (dev server stopped).
- [ ] **Step 4: Commit** `feat(office): staff-only lease document link`.

### Task 6: Editor — Units tab, unit editor, leases and documents

**Files:**
- Create: `web/components/admin/office/editor/UnitsPanel.tsx`, `UnitEditor.tsx`, `LeasePanel.tsx`, `LeaseDocuments.tsx`
- Modify: `web/components/admin/office/editor/OfficeEditor.tsx` (tab `units`; pad switches to the chosen floor's plan space), `TowerPanel.tsx` (Code field → `setTowerCodeAction`), `web/app/(admin)/admin/(dash)/projects/[id]/office/edit/page.tsx` (for rank ≥ 2 also load leases and lease documents; pass `leases`, `documents`, `today`)

**Interfaces:**
- Consumes: Tasks 3–4; ShapePad and editor-state (Phase 3).
- Produces: Units tab — tower and floor selects, each option suffixed with its mismatch count (`statusAdvice` over that tower/floor's units), compound total above; pad: `width/height` = the floor's `plan_width/plan_height`, `imageUrl` = `plan_image_url`, `mPerPx` = floor ring bbox width in metres ÷ `plan_width`, outlines = the floor's unit shapes (fill by status, selected azure), `editing` = the selected unit's shape or a new draft; tools: **Whole floor** (`outlineToPlan` of the floor's ring → one unit), **Split into N** (number input → `splitFloor`), **Draw a suite** (Rectangle / L-shape / Trace via the existing preset text + `presetRing` with the plan `mPerPx`); new units get `nextUnitNumber`. `UnitEditor` — name preview, type, capacity, cabins, meeting rooms, fit-out, asking rent/basis/deposit, available-from, area (drawn vs typed with "use drawn"), status select with the advice line and its one-click button, Save shape (when corners moved), Delete (two-step). `LeasePanel` (editors only) — current leases first, then past; add/edit form with every field; End lease (date, default today); seats occupied / capacity line. `LeaseDocuments` — list (opens `/api/admin/office-docs/{id}` in a new tab), upload (`prepareDocumentUploadAction` → browser `createBrowserClient().storage.from('lease-documents').uploadToSignedUrl(path, token, file)` → `addDocumentAction`), delete (two-step). Viewers: Units tab read-only except the status select; no lease panel.

- [ ] **Step 1:** UI glue without a DOM test environment (Phase 2/3 ruling); behaviour pinned by Tasks 1–4 and checked in Task 8. Ledger it.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Tests, typecheck, build (dev server stopped; public routes still `●`).
- [ ] **Step 4: Commit** `feat(office): units tab, unit editor, leases and documents`.

### Task 7: 3D view — status on the unit card

**Files:**
- Modify: `web/components/office/viewer/UnitCard.tsx`, `OfficeViewer.tsx`, `web/app/(admin)/admin/(dash)/projects/[id]/office/page.tsx`, `web/server/office/services/office-model.service.ts` (+ test)

**Interfaces:**
- Consumes: `setUnitStatusAction` (Task 4), `statusAdvice` (Task 3).
- Produces: `UnitPrivate` gains `advice: Advice` (computed in `getOfficeModel` with `withPrivate`, using `today`); `OfficeViewer` prop `projectId: string | null` and `canSetStatus: boolean` (page: rank ≥ 1); `UnitCard` shows a status select when `canSetStatus` (change → `setUnitStatusAction` → `router.refresh()`), and for editors the advice line with its one-click button. Public use (Phase 5) passes `canSetStatus=false`, no `projectId`.

- [ ] **Step 1: Failing test** in `office-model.service.test.ts`: `adds status advice for editors` (a unit with status available, capacity 10, one current lease of 10 seats → `privateByUnit[u].advice.suggest === 'occupied'`); viewers' call still returns `privateByUnit === null`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests + typecheck pass.
- [ ] **Step 5: Commit** `feat(office): status menu and advice on the 3D unit card`.

### Task 8: Browser check on a test project

**Files:** none new (fixes go where they belong, failing test first where a pure function is at fault).

- [ ] **Step 1:** New draft managed-office project "Units Test" under Office Demo (New project screen); in the editor: grid, one tower (code `T1`, 6 floors), GIF `phase4_office_units.gif`.
- [ ] **Step 2:** See on screen: whole-floor unit on floor 1 (`T1-0101`); split floor 2 into 3 (`T1-0201…03`); two drawn suites on floor 3; edit a corner → area changes; type an area → kept after another corner edit; lease of 6 on a 10-seat unit, second lease of 5 refused with the sentence; seats occupied 6/10 shows; status suggestion appears and its button sets Occupied; mismatch counts in the pickers; delete a unit with a lease refused; tower code change renames units; upload a PDF to a lease (the extension's file upload, a small PDF written to the scratchpad) and open it via the link; the 3D view card status menu changes a status; Manyata editor and 3D view unchanged.
- [ ] **Step 3:** Signed-out link check: `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/api/admin/office-docs/<id>` → `404`. Viewer: covered by Task 2's storage checks and RLS (no viewer session in the extension) — ledger.
- [ ] **Step 4:** Delete the test project and its storage objects (as postgres: `delete from storage.objects where bucket_id = 'lease-documents' and name like '<companyId>/<projectId>/%'`, then the project); confirm Office Demo is back to Manyata only.
- [ ] **Step 5: Commit** fixes; ledger the rulings.

### Task 9: Knowledge base and docs

**Files:**
- Modify: `knowledge/modules/office.md`, `knowledge/INDEX.md`, `knowledge/tables/public.office_units.md`, `public.office_buildings.md`, `public.office_leases.md`, `public.office_lease_documents.md`, `public.units.md` (office naming), a storage entry if `knowledge/` documents buckets (follow `knowledge/README.md`), `docs/managed-office/03-implementation-plan.md` (Phase 4 done), `05-database-schema.md` (as built), `README.md`; copy `docs/managed-office/*.md` to `../managed-office-docs/`.
- Create: `knowledge/flows/office-units-leases.md` (units → status → leases → documents; who sees what).

- [ ] **Step 1:** Update the files.
- [ ] **Step 2:** `node knowledge/check.mjs --strict` → 0 errors, all source files covered.
- [ ] **Step 3: Commit** `docs(office): knowledge base and plan for Phase 4`.
