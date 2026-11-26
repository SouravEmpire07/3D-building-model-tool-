# 3. Implementation plan

Seven phases. Each ships on its own and is checked by hand before the next begins. The base code has no automated tests, so `pnpm typecheck` runs after every phase and the residential checks below are repeated.

**Residential check (repeat after every phase):** create, edit and publish an apartment project; open its public plan and map pages; change a unit status. All must behave as before.

## Phase 0 — Know the real database

- Read the live schema (done 23 Nov 2026, findings in [05-database-schema.md](05-database-schema.md#phase-0-checklist)).
- Save it as a baseline migration so the repo matches reality. The existing repo migration files move to `supabase/migrations/_pre_baseline/` (kept for history, not applied).
- Build the `knowledge/` base for the whole app (decision 21): `INDEX.md`, one file per module / table / flow / decision, and a small link-check script.
- Point `CLAUDE.md` at `knowledge/INDEX.md`; carry over the CLAUDE.md cleanup from the retired `Xplore-PDIM-2` copy.
- No app code changes.

**Check:**
- The baseline applied to a temporary Supabase branch matches the live database (tables, columns, enums, functions, triggers, policies, publication); the branch is then deleted.
  **Done 23 Nov 2026:** all 17 fingerprint categories matched after adding `public`'s default privileges to the baseline; branch `phase0-baseline-check` deleted.
- The knowledge link check passes, and every file it names exists.

## Phase 1 — Foundations

- Migration 1 (enum labels) and Migration 2 (tables, access rules, triggers).
- `types/office.ts`, additions to `types/db.ts`.
- The new project type added in all ten places (see [04-base-code-changes.md](04-base-code-changes.md)).
- A new "Managed office" tile in project creation (the Commercial placeholder stays); an empty `OfficeManage` screen.
- Vitest added as a dev-only dependency (`pnpm test`).

**Check:**
- An office draft project can be created.
- Logged out, reading `office_leases` returns nothing. Signed in as a viewer, it also returns nothing.
- A viewer changing asking rent is refused; changing status is allowed.
- Changing office status moves the old `units.status`.

**Done 23 Nov 2026** (plan: `docs/superpowers/plans/2026-11-23-phase-1-foundations.md`). Migrations `20261123110808_office_enum_labels`, `20261123111232_office_tables` and (after the whole-branch review) `20261123112820_office_review_fixes` applied to live; `supabase/tests/office_phase1_checks.sql` proves all four checks above plus 14 more on live, inside a rolled-back transaction ("ALL 18 CHECKS PASSED"). Vitest: 12 tests. Browser click-through done 23 Nov 2026 (local app, signed in as platform staff): the Managed office tile created a draft that opened `OfficeManage` (site scale 0.1 m/px), the project list showed "Managed office · Draft", an existing apartment project's manage screen was unchanged; the test project was then deleted.

## Phase 2 — The model viewer

- `lib/office/*` maths library.
- `components/office/renderer/*` and `components/office/viewer/*`.
- Staff view page.
- A seed file with one demo office compound.
- Vitest tests for the `lib/office/` maths (see Tests below).

**Check:** orbit, zoom, click tower → floor → unit, Escape steps back, breadcrumb jumps work, towers overlap correctly from every angle, pinch zoom works on a phone, ivory brand palette only (no dark mode), "Notice given" shows as hatched red and the legend matches, `pnpm test` passes.

**Done 24 Nov 2026** (plan: `docs/superpowers/plans/2026-11-23-phase-2-model-viewer.md`). Browser check recorded in `phase2_office_viewer.gif`: every item above passed except pinch zoom and the phone layout, which cannot be driven from the Chrome extension and are left for the owner. Vitest: 48 tests. Demo: Manyata Tech Park under company `office-demo` (34 buildings, 378 units, 336 illustrative leases).

## Phase 3 — Editor: compound, buildings, towers, floors

- `SiteSetup`, `ShapePad`, `TowerPanel`, `OfficeFloorList`, `LevelDetails`.

**Check:**
- Draw a 20 × 30 m rectangle and an L-shape; both appear the right size in the model.
- Trace a tower over an uploaded site plan.
- Replace the site image; tower outlines stay in place.

**Done 24 Nov 2026** (design `docs/superpowers/specs/2026-11-24-phase-3-editor-design.md`, plan `docs/superpowers/plans/2026-11-24-phase-3-editor.md`). Owner choices: one workspace; upper floors may have their own outline; floors may have their own height; a new SVG pad. Browser check in `phase3_office_editor.gif`: all three checks passed plus a podium tower, the refusal to cut floors with units, and Manyata unchanged. Uploads were not exercised locally (no service-role key in `.env.local`); the image steps were checked through the database functions. Live SQL checks: 21 (rolled back). Vitest: 92.

## Phase 4 — Units, status, leases

- `UnitEditor`, `LeasePanel`, lease document upload and staff-only download.
- Data entry at every level.

**Check:**
- Create a whole-floor unit in one click, and several suites on another floor.
- Lease seats cannot push a unit above its capacity; seats occupied updates from the leases.
- A viewer can change status only, and sees no lease panel.
- A lease document opens for an editor, and fails for a viewer and when logged out.

**Done 24 Nov 2026** (design `docs/superpowers/specs/2026-11-24-phase-4-units-leases-design.md`, plan `docs/superpowers/plans/2026-11-24-phase-4-units-leases.md`). Owner choices: status set by people with lease-based suggestions; status menu on the 3D card and in the editor; lease documents in a private bucket for editors only; a Units tab; tower codes (units named CODE-FFNN); a typed chargeable area is never overwritten. Browser check in `phase4_office_units.gif`: every check above passed (the viewer cases through the database and storage checks). Live SQL checks: 19 (rolled back). Vitest: 120.

## Phase 5 — Public view

- Office branch on the public plan page; office wording on the landing page.
- Per-unit enquiry form (`EnquiryForm`, `kind: unit_enquiry`) on the unit card.

**Check:**
- The public page shows the model, colours, asking rent, deposit and available-from date.
- The browser's network tab shows no lease data and no seat occupancy.
- An enquiry from a unit card appears in the admin, linked to that unit.
- A production build lists the plan page as statically generated.
- A residential project's plan page is unchanged.

**Done 25 Nov 2026** (design `docs/superpowers/specs/2026-11-25-phase-5-public-view-design.md`, plan `docs/superpowers/plans/2026-11-25-phase-5-public-view.md`). Owner choices: Manyata stays a draft until deployment (decision 34); enquiries only for available / notice-given units (35); deposit in months of rent (36); a real enquiry tested with the owner's key. Browser check in `phase5_public_view.gif` on a throwaway project published only for the check, then deleted: every check above passed, plus the office landing page, `/{project}/{unit}` opening that unit's card, Escape while typing keeping the card open, and three crafted enquiries (another company's project or unit, an occupied office unit) refused with 400. The page HTML, its data payload and the live page carry no client name, seat occupancy or lease field. Production build: plan, landing and unit pages all static (●). Vitest: 149.

## Phase 6 — Hardening

- Live status updates.
- A guard so residential screens cannot change an office unit's status out of step.
- Notes added to `CLAUDE.md`.

**Check:** with two browsers open, a status change in one appears in the other without reload; a bulk status edit on an office unit through the residential inventory table is refused.

**Done 26 Nov 2026** (design `docs/superpowers/specs/2026-11-25-phase-6-live-status-design.md`, plan `docs/superpowers/plans/2026-11-25-phase-6-live-status.md`). Owner choices: live updates for office units only (decision 37); a database rule plus closed residential screens (38); public pages rebuilt on every office edit (39). Live SQL checks: 6 (rolled back) — the bulk residential status edit on office units is refused for the database owner and for an editor, while office status still syncs and residential units are unaffected. Browser check in `phase6_live_status.gif` on a throwaway project (production server): a status change in the staff view appeared in the public view without reload (unit colour, floor bar, card); an open enquiry form kept its text with the notice and Send disabled; a fresh public load showed the new status at once; `/inventory` and `/mapping` landed on the office screen; a draft project's change never reached the anonymous tab. Vitest: 171.

## What the operator does when it is finished

1. New project → "Managed office" → name it, then choose a blank grid or upload a site plan.
2. Add Buildings (names and details).
3. Add Towers: pick a preset or draw the outline, enter floor count and floor height. The block appears in the model at once.
4. Floors are generated from the count; a floor plan image can be added per floor.
5. On a floor, add Units: "whole floor" in one click, or draw suites and seating areas; enter specs, seats and asking rent.
6. Set status; add a lease when a unit is let.
7. Publish. Staff see everything; the public sees the same model without lease details.

## Tests

None exist today. Vitest is added in Phase 1 (dev-only, decision 16) and covers these pure functions:

- Polygon area, winding direction, preset shapes
- Pixel ↔ metre conversion
- Projection, wall visibility, back-to-front ordering
- Camera fitting and shortest-turn rotation
- Status mapping (must equal the SQL trigger) and per-floor tallies
