---
id: flows/polygon-mapping
type: flow
title: Polygon mapping
summary: Drawing unit_shapes on the site plan (floor_id null) or a floor plan, the pixel coordinate convention, and the single Leaflet flip.
files:
  - web/app/(admin)/admin/(dash)/projects/[id]/mapping/page.tsx
  - web/components/admin/polygon/MappingShell.tsx
  - web/components/admin/polygon/PolygonEditor.tsx
  - web/lib/leaflet-coords.ts
  - web/components/admin/project/ProjectFields.tsx
  - web/components/admin/structure/FloorList.tsx
tables:
  - public.unit_shapes
  - public.units
  - public.floors
  - public.projects
depends_on:
  - modules/admin-mapping
  - modules/admin-structure
  - modules/admin-projects
updated: 2026-11-23
---

# Polygon mapping

## Coordinate convention
- A SURFACE is one image: the project site plan (`projects.site_plan_image_url`, shapes with
  `unit_shapes.floor_id IS NULL`) or a floor plan (`floors.plan_image_url`, shapes with that
  `floor_id`). A polygon belongs to the (unit, surface) pair; two shapes on two floors = duplex.
- `unit_shapes.polygon` = `[[x, y], ...]` in the surface image's NATURAL pixels, origin
  top-left, y down (SVG convention). The viewer, map and `lib/geo.ts` use it as-is.
- The ONLY flip: `lib/leaflet-coords.ts` for Leaflet `CRS.Simple` (lat 0 = image bottom):
  load `lat = H - y`, save `y = round(H - lat)`, vertices clamped to `[0,W]x[0,H]`.
- Stored `site_plan_width/height` and `floors.plan_width/height` should equal the natural
  size; `lib/geo.ts` projects with the stored size.

## Steps
1. **Open** — `?layer=mapping` "Open the editor" -> `/admin/projects/{id}/mapping`.
   `mapping/page.tsx`: `projectRank < 2` -> "needs edit access" panel. Else
   `getProjectBundle()` -> `MappingShell`.
2. **Pick surface** — `MappingShell` lists Site plan + every floor, with mapped counts per
   surface; opens the first with artwork and unmapped units; refuses under 768px.
3. **Load image** — `PolygonEditor` loads the image, takes `naturalWidth/Height` (stored
   size only as fallback), sets `imageBounds(w,h)`, draws each shape with
   `polygonToLatLngs`, coloured by unit status.
4. **Draw** — click vertices, finish (>= 3 points). `saveNew()`:
   - Existing unit (from list / "assign to"): refused if it already has a shape on this surface.
   - New unit (the only way plots are created): checks number, reserved words
     (`isValidUnitIdentifier`), duplicate number on this surface, area > 0; inserts `units`
     (`building_id` = floor's building or null, `floor_id` = surface floor or null). RLS
     `units_editor_write`; `units_before_write` composes `identifier`.
   - Inserts `unit_shapes {unit_id, floor_id, company_id, polygon, is_primary}` where
     `is_primary` is true only if the unit has no primary shape yet. RLS
     `unit_shapes_member_all` (`can_write_project` via the unit); trigger
     `unit_shapes_company` (`inherit_company_from_unit`). Constraints
     UNIQUE(unit_id, floor_id) and partial unique index one primary per unit.
5. **Edit** — drag vertices / move group; `saveShapes()` updates `polygon` per shape.
   Status, remove shape (unit kept), delete unit (shapes cascade) are also here.
6. **Refresh** — every write ends in `router.refresh()`; `reconcile()` keeps unchanged rows'
   identity so Leaflet layers are not rebuilt.

## Replacing a surface image
- Site plan: `ProjectFields` measures on pick, and AFTER upload rescales all site-plan
  shapes of the project's units by (newW/oldW, newH/oldH), then saves URL + size.
  Building footprints are NOT rescaled ([known-issues](../decisions/known-issues.md)).
- Floor plan: `FloorList.setPlanDims` rescales that floor's shapes at pick time, then saves size.
- Mismatch banner in the editor: `saveStoredDims()` overwrites the stored size with the
  natural size, without moving shapes.
- Generated units start from `FloorList.layout()` in the floor's stored size (1200x800 placeholder).

## Failure cases
- New unit created but shape insert failed -> unit exists without a shape (toast).
- A site-plan shape duplicate is not blocked by the DB (NULL `floor_id` is distinct in the
  UNIQUE constraint); only the editor check stops it.
- `getProjectBundle` reads at most 10000 `unit_shapes` per COMPANY, so very large companies
  could see shapes missing.
