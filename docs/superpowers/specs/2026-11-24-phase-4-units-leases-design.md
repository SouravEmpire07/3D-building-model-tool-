# Phase 4 — Managed-office units, status and leases

Status: draft for the owner's approval (24 Nov 2026). Branch `3d-office-view`.
Builds on: `docs/managed-office/` (decisions 1–32, esp. 5–8, 12, 13, 25), Phase 2 (viewer, unit card, lease-derived
seat facts) and Phase 3 (editor workspace, ShapePad, layered editor code, the SQL function conventions).

## Intent

Fill each floor with what is actually let: units drawn on the floor plan with their specs, a status people keep up to
date, and the leases behind them with their documents. Front-desk staff (viewers) keep status current; editors and
above manage units and leases. Lease and client details never reach viewers or the public (decision 13).

## Goals

1. **Units tab** in the editor (owner, 24 Nov): pick a tower and floor; the pad shows that floor's plan (image, or a blank
   plan sized to the floor's own outline). Ways in: **Whole floor** (one click, the floor's outline), **Split into N**
   (equal parts across the floor's longer side), **Draw a suite** (Rectangle / L-shape / Trace from Phase 3).
2. **Unit details**: number, type (whole floor / part floor / suite / open seating), seat capacity, cabins, meeting
   rooms, fit-out, asking rent + basis, asking deposit, available-from; area computed from the shape; corner edits.
3. **Status set by people** (owner choice 1): a status menu in the editor's unit panel AND on the 3D view's unit card
   (owner choice), for viewers and up. When leases imply a change the editor/card (editors only, who can see leases)
   offers a one-click suggestion; the floor list flags mismatches.
4. **Leases** (editors and up): client, contact name/phone/email, seats, start, end, lock-in, notice period, notice given
   on, rent + basis, deposit, notes. Many per unit; history kept (ending = an end date). Seats occupied is derived.
5. **Lease documents** (owner choice 1): a new private storage area for lease documents only, readable and writable
   solely by editors and above of that project; upload and download use the editor's own sign-in.
6. **Unit names** (owner choice 1): a short **code** per tower; units are named `CODE-FFNN` — floor as two digits (ground
   `00`, basements `B1`), then the unit number (`01`, `02`…): Elm (C4), floor 3, unit 01 → `C4-0301`.

## Non-goals

- Public office page and live (Realtime) status updates — Phase 5.
- Individually drawn desks; duplex units spanning floors; enquiries.
- Changing how residential units are named or stored.

## Anti-goals

- A viewer (or anyone signed out) can read any lease, client name, rent or lease document — by any path, storage included.
- A unit with leases disappears (decision 25: deleting it is refused).
- The Manyata demo's units, names or leases change.
- Status silently changed by the system (option 1: people decide; the system only suggests and flags).

## Constraints

- Layered office code (decision 20); multi-row writes are SECURITY INVOKER database functions with an explicit write
  check (42501) and `OFFICE:<code>` refusals, as in Phase 3. Plain single-row writes check that a row actually changed
  (Phase 3 review: RLS turns a forbidden UPDATE into a silent no-op).
- Viewers may change `office_units.office_status` and nothing else (`office_units_guard_viewer`, Phase 1).
- Uploads: signed upload URLs, direct browser-to-Supabase (CLAUDE.md) — here signed with the caller's session.
- Selection azure `#38b6ff`; ivory admin styling; desktop-only editor; the 3D view's card works on phones.
- Migrations straight to live with rolled-back checks (decision 24).

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **Chosen (documents)** | New private bucket `lease-documents`, storage policies tied to `can_write_project` of the project in the file path; the caller's session signs uploads and downloads | Viewers cannot reach files at all; testable locally; one new bucket and policies |
| | Existing `documents` bucket + service-role route | Its shared policy lets every company member (viewers too) read files directly; needs the server secret |
| **Chosen (drawing)** | A new **Units** tab reusing ShapePad on the floor plan | Units sit next to their floor; Phase 3 tools reused |
| **Chosen (status)** | Status set by people; suggestions + mismatch flags | Keeps the viewer role; can drift if ignored (flags show it) |
| | Status derived from leases | Viewers lose their job; needs a daily job for end dates |

## Decisions taken in the conversation

| # | Decision | By |
|---|---|---|
| E1 | Status stays set by people; lease-based suggestions and mismatch flags | Owner |
| E2 | Status menu on the 3D view's unit card and in the editor | Owner |
| E3 | Lease documents in a new private storage area, editor-and-up of that project only; caller's own sign-in | Owner |
| E4 | Units drawn in a new Units tab (whole floor, split into N, draw a suite) | Owner |
| E5 | Tower code; unit names `CODE-FFNN`; ground floor `00`, basements `B1` | Owner (code); ground `00` my call (matches Manyata) |
| E6 | Unit number auto-fills with the next free number on that floor; editable | My call |
| E7 | Ending a lease = setting its end date; leases are never deleted while the unit exists unless the editor deletes the lease itself | My call |
| E8 | Live status updates stay in Phase 5 | My call (plan order) |
| E9 | A unit's area: starts as the drawn area; an editor may type the chargeable area, and a typed area is never overwritten by later shape or scale changes; the panel shows both | Owner (after the builder check) |
| E10 | Partly let units: "Occupied" is suggested only when current leases fill the seat capacity (or the unit has no capacity); a partly let unit raises no suggestion and no flag; a signed lease that has not started suggests Reserved | My call (after the builder check) |
| E11 | Mismatch flags show in the tower and floor pickers and as a count for the whole compound, so editors load every lease of the project (as the 3D view already does for editors) | My call (after the builder check) |

## The design

### Data (one migration)

- `office_units.area_is_typed boolean not null default false` (E9). Manyata's units are set to typed (their areas came
  from the owner's lists). While false, `units.area_sqft` is the drawn area and is recomputed whenever the shape's size in
  metres changes — a corner edit, and the Phase 3 paths that change metres (`office_set_scale`, a floor outline change that
  refits its plan); a helper `private.office_recompute_area(unit)` is called from those functions. While true, nothing
  overwrites it. The unit panel shows the drawn area beside the typed one.
- `office_buildings.code text` — 1–8 letters/digits, unique per project when set. The tower panel gets a Code field.
  Manyata backfilled from its units' existing names (Elm → C4 …), so nothing about its units changes.
- Unit naming: new office projects use identifier pattern `{number}`, and the office functions write the full name into
  `units.number` (`CODE-FFNN`), exactly as the Manyata seed does — `private.compose_identifier` and residential naming
  are untouched. `office_create_project` changes its pattern to `{number}`; existing office projects without units are
  switched too. Changing a tower's code renames its units (prefix replaced); a floor label change does not (the
  floor part comes from the level).
- Functions (Phase 3 conventions):
  - `office_create_units(p_floor uuid, p_units jsonb) returns uuid[]` — each item `{ number, polygon (floor-plan px),
    unit_type, seat_capacity }`; writes `units` (area from the polygon: plan px → metres via the floor outline's bbox and
    the site scale → sq ft), `office_units`, `unit_shapes`, all in one transaction. Needs the tower code
    (`OFFICE:needs_code`); a duplicate name → `OFFICE:duplicate_unit`.
  - `office_update_unit_shape(p_unit uuid, p_polygon jsonb)` — replaces the shape, recomputes area.
  - `office_rename_unit(p_unit uuid, p_number text)` — the `NN` part only.
  - `office_delete_unit(p_unit uuid)` — `OFFICE:has_leases` while leases exist (decision 25).
  - `office_set_tower_code(p_building uuid, p_code text)` — renames the tower's units.
- Unit details (type, seats, cabins, meeting rooms, fit-out, asking rent/basis/deposit, available-from) and status are
  single-row updates of `office_units` (status allowed for viewers by the existing guard).
- Leases and their documents: single-row inserts/updates/deletes of `office_leases` / `office_lease_documents`; the
  Phase 1 seat trigger refuses over-capacity seats (mapped to a sentence).
- Storage: bucket `lease-documents` (private, PDF/images, size limit as the existing documents bucket). Path
  `{company}/{project}/{lease}/{unique file name}`. Policies for `authenticated`: SELECT, INSERT, DELETE only when
  `private.can_write_project(<project id parsed from the path>)` (a malformed path is simply refused). No anon policy.

### Status suggestions (pure, tested)

`statusAdvice(status, seatCapacity, leases, today)`:
- a current lease with `notice_given_on` set and status ≠ notice → suggest **Notice given**;
- current leases whose seats fill the capacity (or capacity unknown), and status available/reserved → suggest **Occupied**;
- current leases that leave seats free → nothing (a partly let unit may stay Available; the card shows seats free);
- no current lease, a signed future lease (start after today) and status available → suggest **Reserved**;
- no current or future lease and status occupied/notice → flag "No current lease" and suggest **Available**;
- otherwise nothing. "Current" = the Phase 2 rule (no start or start ≤ today; no end or end ≥ today).

### Screens

- **Editor → Units tab**: tower + floor pickers (the selected tower preselected), each showing a count of units whose
  status disagrees with their leases, plus a total for the compound (E11); pad shows the floor plan with its units
  in status colours, the selected one azure; panel: create tools, the unit list for the floor (name, type, status,
  mismatch flag), and for the selected unit: details, status, area, Delete; below, **Leases** (list with current ones
  first, add/edit form, end lease) and **Documents** per lease (upload, open, delete).
- **3D view unit card**: a status menu for viewers and up; for editors, the suggestion line when `statusAdvice` has one.
- **Document link**: `GET /api/admin/office-docs/[id]` — the caller's session reads the document row (RLS: editors
  only) and signs a 5-minute link with the same session (storage policy) → redirect; otherwise 404. Signed-out → 404.
- The editor page loads leases and documents only for editors (as the 3D page does).

## Checks (definition of done)

From the plan: a whole-floor unit in one click and several suites on another floor; lease seats cannot push a unit
above capacity and seats occupied updates from the leases; a viewer can change status only and sees no lease panel;
a lease document opens for an editor and fails for a viewer and when signed out. Added: unit names follow `CODE-FFNN`;
deleting a unit with a lease is refused; the suggestion and mismatch flag appear when status and leases disagree;
Manyata unchanged; knowledge base and docs updated; tests, typecheck, build and the strict knowledge check pass. Live
SQL checks cover the storage policies (viewer and another company's member refused) as well as the functions.

## Left to the builder

Component split (architecture names `UnitEditor`, `LeasePanel` are the starting point); split direction rule details;
exact function signatures and messages; the lease form layout; whether the floor's unit list sorts by name or position.
