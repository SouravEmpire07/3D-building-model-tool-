# 2. Architecture

All paths are under `Xplore-PDIM-2\web\` unless stated.

## Overview

```
            Supabase (Postgres + row-level security)
  existing: projects, blocks, buildings, floors, units, unit_shapes
  new:      office_projects, office_blocks, office_buildings,
            office_floors, office_units            (public-safe)
            office_leases, office_lease_documents  (staff only)
                         │
              lib/office/queries.ts     loads one project's model;
                         │              a withPrivate flag adds leases
              lib/office/*.ts           pure maths: geometry,
                         │              projection, massing, camera
        components/office/renderer/     SvgScene, the swappable
                         │              drawing layer
        ┌────────────────┼─────────────────┐
  Editor (admin)    Staff view (admin)   Public view
  draw + enter data  model + leases      model, no leases
```

## Layers

### 1. Data (Supabase)
Existing hierarchy tables hold structure and geometry. New side tables hold office data. Row-level security decides who reads what, so the public page cannot fetch lease rows even if it tried. Details in [05-database-schema.md](05-database-schema.md).

### 2. Maths library — `lib/office/` (new, no React, no DOM)

| File | Job |
|---|---|
| `geometry.ts` | Polygon area, winding direction, preset shapes (rectangle, L), pixel ↔ metre |
| `projection.ts` | Turn a 3D point into a 2D screen point for a given camera |
| `massing.ts` | Visible walls and floor plates for a tower; back-to-front ordering |
| `camera.ts` | Fit the camera to a compound, tower, floor or unit; eased moves |
| `scene.ts` | Turn database rows into a scene the renderer can draw |
| `status.ts` | Office status → colour, per-floor tallies, seat fill |
| `queries.ts` | Load a project's model; `withPrivate` adds leases for staff |

Keeping these pure makes them testable and independent of how the picture is drawn.

### 3. Renderer — `components/office/renderer/` (new)

| File | Job |
|---|---|
| `types.ts` | The contract: `{ scene, camera, view, selection, tint, onPick }`. Any replacement renderer implements this |
| `SvgScene.tsx` | Draws walls, plates, unit shapes and labels as SVG, reusing elements each frame |
| `useCamera.ts` | Drag to orbit, wheel and pinch to zoom, animated moves |

### 4. Viewer — `components/office/viewer/` (new)
`OfficeViewer.tsx` plus breadcrumb, floor selector with per-floor status bars, unit card, legend, tint toggle, and `useOfficeRealtime.ts` for live status. The unit card has a slot for staff-only content, so the public page never loads lease UI.

### 5. Editor — `components/admin/office/` (new)

| File | Job |
|---|---|
| `OfficeManage.tsx` | The step-by-step manage screen for an office project |
| `SiteSetup.tsx` | Blank grid or uploaded site plan; sets the scale |
| `ShapePad.tsx` | One drawing pad for towers and units, on grid or image |
| `TowerPanel.tsx` | Tower outline, floor count, floor height, details |
| `OfficeFloorList.tsx` | Generate floors, upload floor plans |
| `UnitEditor.tsx` | Draw units, enter specs, seats, rent, status |
| `LeasePanel.tsx` | Client, dates, notice, rent, deposit, documents |
| `LevelDetails.tsx` | Data entry at building, tower and floor level |

### 6. Routes

| Route | File | Who |
|---|---|---|
| Manage (editor) | existing `app/(admin)/admin/(dash)/projects/[id]/page.tsx`, branching to `OfficeManage` | Staff |
| Staff model view | new `app/(admin)/admin/(dash)/projects/[id]/office/page.tsx` | Staff |
| Lease document link | new `app/api/admin/office-docs/[id]/route.ts` | Staff |
| Public model | existing `app/(public)/[company]/[project]/plan/page.tsx`, branching to the office viewer | Public |

The public model reuses the existing `/plan` address so no new routing rules are needed.

### 7. Backend structure for office code (decision 20)

```
 browser (client components)
        │  calls server actions only (realtime subscription is the one exception)
 server/office/actions/*.ts     'use server': who is calling, input shape, call a service
        │
 server/office/services/*.ts    business rules (seat capacity, status mapping,
        │                       area from shape); no Supabase calls
 server/office/repositories/*.ts  the only code that queries Supabase for office
        │                       data; one per aggregate; takes the caller's client
 Supabase (row-level security still enforced)
```

- Repositories receive the request's Supabase client, so row-level security applies to the real caller; nothing uses the service-role key except where existing code already does.
- The public page (a server component) calls services directly at build time, with the anonymous client.
- Office screens do not reuse existing components that write to Supabase directly (`useMutator`, `GroupList`). They get small office equivalents that call actions. Presentational and upload helpers are still reused.
- Pure maths stays in `lib/office/` (no React, no Supabase), so services and the viewer share it.

## Reused unchanged

`FileUpload.tsx`, `UnitMedia.tsx` (photos and public documents only), `ProjectFields.tsx`, `PublishPanel.tsx`, `LayerNav.tsx`, `EnquiryForm.tsx`, `lib/storage.ts`, `lib/admin.ts` (`requireMember`, `projectRank`), the selection colour in `components/map/map-theme.ts`, and the grey massing colours in `app/globals.css`.

## Data flow

Every write below goes screen → action → service → repository (section 7).

1. **Compound.** `CreateProject` (the managed-office branch) creates a `projects` row (kind `managed_office`) and an `office_projects` row. `SiteSetup` stores the grid size or image, and the scale.
2. **Buildings.** An office building list writes `blocks` and `office_blocks`.
3. **Towers.** `ShapePad` works in metres and converts to site pixels. `TowerPanel` creates `buildings` (footprint, floor height) and `office_buildings`.
4. **Floors.** `OfficeFloorList` creates a range of `floors` and optionally uploads a plan image.
5. **Units.** `UnitEditor` draws the shape; the unit repository calls the `office_create_unit` database function, which writes `units`, `office_units` and `unit_shapes` together.
6. **Status.** Updating `office_units.office_status` fires a trigger that keeps the old `units.status` in step, and Realtime broadcasts the change.
7. **Views.** Editors and above load with leases (and seat occupancy derived from them); viewers and the public load without, and the database refuses lease reads from both.

## Rules from the base code that this design follows

- Selection is always azure, never a status colour.
- Public pages keep `revalidate` and `generateStaticParams`.
- Clicks are resolved with `elementFromPoint`; labels ignore pointer events.
- Uploads go under `{companyId}/`.
- Reduced-motion preference turns camera animation into a jump.
- No fixture or demo route is left in the app; demo data is a seed file.
