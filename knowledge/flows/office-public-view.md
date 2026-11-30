---
id: flows/office-public-view
type: flow
title: Office 3D model view (public)
summary: A visitor opens a published managed-office project's /plan; the server builds the scene from anon-readable rows only (no leases), the client viewer opens any ?unit= deep link, and open units offer an enquiry form that posts to /api/enquiries.
files:
  - web/app/(public)/[company]/[project]/plan/page.tsx
  - web/app/(public)/[company]/[project]/[identifier]/page.tsx
  - web/app/(public)/[company]/[project]/page.tsx
  - web/components/office/viewer/PublicOfficeShell.tsx
  - web/components/office/viewer/OfficeViewer.tsx
  - web/components/office/viewer/UnitCard.tsx
  - web/lib/office/public-unit.ts
  - web/lib/office/availability.ts
  - web/lib/office/view-state.ts
  - web/lib/enquiry-target.ts
tables: [public.projects, public.office_projects, public.buildings, public.floors, public.units, public.unit_shapes, public.office_units, public.enquiries]
depends_on: [modules/office, modules/public-site, flows/unit-enquiry]
updated: 2026-11-30
---

# Office 3D model view (public)

Phase 5 (25 Nov 2026). Design: `docs/superpowers/specs/2026-11-25-phase-5-public-view-design.md`.

## Steps
1. **Landing** — `/{project}` for a `managed_office` project loads the public model and shows Units / Available now /
   Becoming available (`officeAvailability`: `office_status` available vs notice, units and sq ft) plus an
   "Explore the 3D model" button and a "3D model" tile → `/{project}/plan`. No residential price or "Homes" stats.
2. **Plan page** — `/{project}/plan` (static `●`, `revalidate = 300`) branches on `project.kind` (metadata too: an
   office gets the title "3D view — {name}" and a rent-not-price description): for offices it calls
   `getOfficeModel(officeModelRepository(createStaticClient()), id, { withPrivate: false })` — which returns before any
   lease read — then `buildScene` on the server. Anon RLS (`project_is_public`) means only a published project of an
   active company returns rows; `office_leases` has no anon policy at all.
   The scene carries the landscaping too (roads from `office_projects.site_roads` — anon can read the column, rows
   limited to published projects by the same policy — and the planted trees), and the viewer shows the
   OpenStreetMap credit when the roads came from it.
3. **Shell** — `PublicOfficeShell` (client) reads `?unit=` with `useSearchParams` inside `Suspense` (so the page stays
   static) and renders `OfficeViewer` with `initialUnitId`, `enquiry {companyId, projectId}` and a `homeLink` back to
   the landing page. It never passes `projectId`, `canSetStatus` or `privateByUnit`, so the card has no status menu,
   no suggestion and no "Staff only" block.
4. **Deep link** — `/{project}/{identifier}` for an office unit redirects (temporary) to `/plan?unit=<id>`; the viewer's
   first fit goes to `viewForUnit(scene, id)`, or the compound when the unit is not drawn (no shape, basement, unknown).
5. **Card** — public facts plus `Asking deposit` (`depositLabel`: months of rent). `isEnquiryOpen(status)` (available or
   notice) shows "Enquire about this unit" → the existing `EnquiryForm` inside the card (kind `unit_enquiry`, with
   `unitId`); other statuses show "Not open for enquiries right now." The card is keyed by unit, so switching units
   closes the form. Escape anywhere inside the form (`escapeKeepsCard`) does not close the card.
6. **Enquiry** — `POST /api/enquiries` re-checks the target server-side (`validateEnquiryTarget`; see
   [unit-enquiry](unit-enquiry.md)) and the admin list shows the unit's identifier.
7. **Live status** (Phase 6) — `PublicOfficeShell` passes `liveProjectId`; `useOfficeLiveStatus` subscribes to
   `office_units` UPDATEs (channel `office-{id}`, filter `project_id`), `parseLiveRow` keeps only valid statuses of
   this project, `applyLiveStatus` recolours units and recounts floors. One subscription per project for the life of the
   view; after a dropped connection rejoins (`isRejoin`) the view calls `router.refresh()`, because realtime does not
   replay missed changes and the public pages are rebuilt on every office edit. Anon receives changes only for published
   projects (RLS). A unit that closes while its form is open keeps the form and typing, shows "This unit is no longer
   open for enquiries." and disables Send (`cardEnquiryMode`).
8. **Fresh load** — office editor/units actions call `revalidateOfficePublic` → `revalidatePath(path)` (no type) for
   `publicPagesToRebuild`: `/{company}/{project}` and `/{company}/{project}/plan`, so both are rebuilt on each office
   edit (unit pages only redirect). A typed call (`'page'`/`'layout'`) silently matched nothing — see CLAUDE.md.

## Failure cases
- Project unpublished or company paused → anon reads return nothing → 404.
- A change made outside the office tools (direct SQL) is not pushed to the page cache: a fresh load can be up to 5
  minutes old, though open views still update live. Live updates carry status only (not new units or asking terms).
- `/map` stays 404 for offices (`map_view_enabled` is false at creation).
