---
id: flows/office-units-leases
type: flow
title: Office units, status and leases (staff)
summary: Editors draw units on a floor plan (whole floor, split into N, suites) named CODE-FFNN, manage their details and leases with private documents; viewers and up set status from the editor or the 3D unit card, with lease-based suggestions for editors.
files:
  - web/components/admin/office/editor/UnitsPanel.tsx
  - web/components/admin/office/editor/UnitEditor.tsx
  - web/components/admin/office/editor/LeasePanel.tsx
  - web/components/admin/office/editor/LeaseDocuments.tsx
  - web/components/office/viewer/UnitCard.tsx
  - web/server/office/services/office-units.service.ts
  - web/server/office/services/office-leases.service.ts
  - web/app/api/admin/office-docs/[id]/route.ts
  - supabase/migrations/20261124140000_office_units.sql
  - supabase/migrations/20261124141000_office_lease_documents_storage.sql
tables: [public.units, public.office_units, public.unit_shapes, public.office_buildings, public.office_leases, public.office_lease_documents]
depends_on: [modules/office, flows/office-edit-model, modules/lib-auth]
updated: 2026-11-24
---

# Office units, status and leases

## Steps
1. **Tower code** — Tower tab → Code (e.g. C4); without it units cannot be named (`OFFICE:needs_code`).
2. **Units** — Units tab → tower + floor; the pad shows the floor plan. Whole floor (the floor outline), Split into N
   (equal parts across the longer side) or a drawn suite → `office_create_units` writes `units` (number = name,
   area = drawn), `office_units`, `unit_shapes` in one transaction. Names `CODE-FFNN` (ground `00`, basements `B1`).
3. **Details** — type, seats, cabins, rooms, fit-out, asking rent/basis/deposit, available-from; a typed chargeable
   area sets `area_is_typed` and is never overwritten; reshaping or rescaling only moves the drawn area.
4. **Status** — set by people: editor unit panel or the 3D card (viewers and up; the database guard limits viewers to
   status). Editors see the suggestion from `statusAdvice` and mismatch counts per tower, floor and compound.
5. **Leases** (editors) — save / end (end date) / delete; seats occupied = sum over current leases; the seat trigger
   refuses over-capacity seats with its own sentence.
6. **Documents** (editors) — upload signed with the caller's session into `lease-documents`; open via
   `/api/admin/office-docs/[id]` (300 s signed link); viewers, other companies and signed-out callers get 404.

## Failure cases
- Deleting a unit with leases → `OFFICE:has_leases`. Duplicate names / codes → `OFFICE:duplicate_unit` / `duplicate_code`.
- A forbidden single-row update returns zero rows → "Your role cannot edit this project."
