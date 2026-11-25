# Phase 5 — Managed-office public view

Status: draft for the owner's approval (25 Nov 2026). Branch `3d-office-view`.
Builds on Phase 2 (viewer, scene), Phase 4 (unit card, status) and `docs/managed-office/` (decisions 12, 13, 15, 32, 33).

## Intent

Prospective tenants see a published managed-office compound on its public plan page: the 3D model in status colours,
each unit's public facts, and a way to enquire about a unit. Nothing staff-only (leases, clients, seat occupancy,
status suggestions) ever reaches the public.

## Goals

1. `/{project}/plan` shows the office viewer for `managed_office` projects (owner: option 1, branch inside the existing
   page), pre-built and refreshed exactly as today (`revalidate` + `generateStaticParams`, static `●` in the build).
2. Public unit card: type, area, floor, seats, fit-out, asking rent, **asking deposit** (added to the scene),
   available-from — and **Enquire about this unit**, which opens the existing `EnquiryForm` inside the card with
   `unitId` / `unitIdentifier` set (kind `unit_enquiry`).
3. Office wording on the project landing page, an availability summary (units available, sq ft available) and the
   primary button **Explore the 3D model** → `/{project}/plan`.
4. Office unit pages `/{project}/{identifier}` redirect to `/{project}/plan?unit={unitId}`; the viewer opens that unit's
   card (read on the client with `useSearchParams` inside `Suspense`, per CLAUDE.md).
5. The enquiry API checks that the unit belongs to the project, the project to the company, and the project is public
   (`project_is_public`) before saving — a pre-existing gap that a public enquiry form on every office unit makes matter.

## Non-goals

- Live status updates and the residential-status guard (Phase 6).
- Publishing the Manyata demo (owner, 25 Nov: it stays a draft until this branch is deployed — production shares the
  database and runs code that does not understand office projects).
- A compound-level enquiry form, SEO structured data for offices, a public map view for offices (`/map` stays 404).

## Anti-goals

- Any lease, client name, seat-occupancy number or status suggestion in the public HTML, RSC payload or network traffic.
- A residential plan page, landing page or unit page that renders or behaves differently.
- The public plan page becoming dynamic (`ƒ`).
- A status menu on the public card (it needs `projectId` + `canSetStatus`, which the public page never passes).

## Constraints

- Public reads use `createStaticClient()` (anon); the scene is built on the server with `getOfficeModel(…, { withPrivate:
  false })` → `buildScene`; the client viewer gets only `scene`.
- No `searchParams` in public server components; the `?unit=` deep link is read client-side.
- `next/dynamic` with `ssr: false` only inside a `'use client'` shell (CLAUDE.md).
- Ivory office palette; selection azure; existing enquiry rules (service-role route, HMAC rate limit, save first, CRM never
  blocks) unchanged.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **Chosen** | Branch inside `/{project}/plan` on `project.kind` | Keeps the URL the architecture chose; static; residential path untouched |
| | New `/{project}/model` route | New routing and reserved-slug rules |
| | Load the scene in the browser | Not pre-built; slower first load; fails the static check |

## Decisions

| # | Decision | By |
|---|---|---|
| P1 | Manyata stays a draft until deployment; the browser check uses a test project published for minutes, then unpublished and deleted | Owner |
| P2 | Branch inside the existing plan page | Owner |
| P3 | Enquiry button opens the existing form inside the card | My call |
| P4 | Office unit pages redirect to the plan with the unit open | My call |
| P5 | Landing page: office wording, availability summary, "Explore the 3D model" | My call |
| P6 | Enquiry API checks unit ↔ project ↔ company and that the project is public; the checks live in a pure, unit-tested function | My call |
| P7 | Enquiries are open for **available** and **notice given** units only; reserved, occupied and blocked show "Not open for enquiries right now"; the API refuses an office unit enquiry for other statuses | Owner (after the builder check) |
| P8 | Asking deposit means **months of rent**: the editor field reads "Asking deposit (months of rent)" (whole months, 0–36); the card shows "6 months' rent" | Owner (after the builder check) |
| P9 | Before the browser check the owner puts `SUPABASE_SERVICE_ROLE_KEY` into `web/.env.local` themselves (never handled by the builder), so a real enquiry is sent and seen in the admin | Owner (after the builder check) |
| P10 | The admin enquiry list shows the unit's name (e.g. C4-0301) when an enquiry names a unit — for residential enquiries too; nothing else on that page changes | My call (after the builder check) |
| P11 | Landing summary shows "available now" (units, sq ft) and "becoming available" (notice given) separately, counted from `office_units.office_status` | My call (after the builder check) |

## The design

- **Data:** `SceneUnit.askingDeposit` (from `office_units.asking_deposit`); nothing else is added to the scene. The
  public scene is the same `buildScene` output the staff page uses minus nothing — it already carries no lease data.
- **Plan page:** `app/(public)/[company]/[project]/plan/page.tsx` loads the project as today; when
  `project.kind === 'managed_office'` it builds the scene with the static client and renders a client shell around
  `OfficeViewer` (no `privateByUnit`, no `projectId`, `canSetStatus=false`) plus the company/project header the page
  already has. Residential projects keep the existing `PlanShell` path byte-for-byte.
- **Unit card:** shows the deposit; when `enquiry` props are passed (public page only) shows the Enquire button →
  `EnquiryForm` with `companyId`, `projectId`, `unitId`, `unitIdentifier`. Available, reserved and notice units can be
  enquired about only when the unit is available or notice given (P7); other statuses show "Not open for enquiries right
  now". The deposit reads "N months' rent" (P8).
- **Deep link:** `OfficeViewer` accepts `initialUnitId` (from `?unit=`) and drills to tower → floor → unit once mounted.
- **Landing page:** for office projects, the kind label and description read as office space; the stats show units
  available and sq ft available (from `office_units` / `units`, public-safe) instead of the residential pricing summary.
- **Unit page:** for office units, `redirect` to the plan deep link (permanent redirects are not used — a unit could move).
- **Enquiry API:** before inserting, when `projectId` is given it must belong to `companyId` and `project_is_public`;
  when `unitId` is given it must belong to that project; for an office unit (`kind = managed_office`) its office status
  must be available or notice (P7); otherwise 400 with the existing generic error. The rules live in a pure function
  (`validateEnquiryTarget`) with unit tests; the route only fetches the rows and calls it.
- **Admin enquiry list:** shows the unit's identifier next to the project when `unit_id` is set (P10).
- **Editor:** the deposit field label and validation follow P8 (`asking_deposit` stores months).

## Checks (definition of done)

From the plan: the public page shows the model, colours, asking rent, deposit and available-from; the network tab shows
no lease data and no seat occupancy; an enquiry from a unit card appears in the admin linked to that unit; the build
lists the plan page as static; a residential project's plan page is unchanged. Added: an office unit URL lands on the
plan with that unit open; an enquiry naming another company's unit is refused; the test project is unpublished and
deleted afterwards; knowledge base and docs updated; tests, typecheck, build and the strict knowledge check pass.

## Left to the builder

Component split for the public shell; exact landing-page layout; the deep-link animation (instant is fine); wording.
