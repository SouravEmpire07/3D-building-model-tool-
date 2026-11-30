---
id: flows/office-edit-model
type: flow
title: Office editor — building the model (staff)
summary: An editor sets up the site (grid or plan, scale), groups towers into buildings, draws tower outlines (presets or tracing) and floors with per-range outline and height overrides; every change is one database function run with the caller's rights.
files:
  - web/app/(admin)/admin/(dash)/projects/[id]/office/edit/page.tsx
  - web/components/admin/office/editor/OfficeEditor.tsx
  - web/components/admin/office/editor/ShapePad.tsx
  - web/server/office/actions/office-editor.actions.ts
  - web/server/office/services/office-editor.service.ts
  - web/server/office/repositories/office-editor.repository.ts
  - supabase/migrations/20261124120000_office_editor_site.sql
  - supabase/migrations/20261124121000_office_editor_towers.sql
tables: [public.projects, public.office_projects, public.blocks, public.office_blocks, public.buildings, public.office_buildings, public.floors, public.office_floors, public.unit_shapes]
depends_on: [modules/office, modules/lib-auth]
updated: 2026-11-30
---

# Office editor

## Steps
1. **Open** — manage screen "Open editor" → `/admin/projects/{id}/office/edit`; gate as the 3D view
   (`requireMember`, `managed_office`, rank 0 → 404). Rank ≥ 2 edits; rank 1 read-only. Model loaded without leases.
2. **Site** — blank grid (`office_set_grid`, metres → px at the current scale, calibrated) or a plan image
   (`office_replace_site_image`: first image on an empty compound; a replacement must keep proportions within 1 %
   and rescales every footprint and floor outline plus the scale). Scale from two clicks (`office_set_scale`,
   pixels unchanged). A grid compound that already has towers brings its first plan in through ONE flow
   (`office_import_site_image`): upload → two-point scale → towers keep their metres → Move all → Save.
   Stored roads (`office_projects.site_roads`) move and scale with the outlines in all three site actions.
3. **Buildings** — `blocks` + `office_blocks`; deleting one ungroups its towers (`block_id` SET NULL).
4. **Towers** — outline from Rectangle / L-shape (metres, placed by a click) or Trace, then corner edits;
   `office_create_tower` writes the building, its office row and floors B<n>/G/1… with office rows and blank plans;
   `office_update_tower`, `office_set_floor_count`, `office_delete_tower`.
5. **Floors** — `office_apply_floor_range` sets / clears `floors.outline` and `office_floors.floor_height_m` on every
   floor in the range; `office_set_floor_plan` attaches a plan image (unit shapes rescale to it).
6. **Result** — the 3D view draws each floor at its own outline and height (`slabsOf`).

## Failure cases
- Outline with < 3 corners, crossing itself or with no area → refused before saving.
- Removing floors / a tower with units → `OFFICE:has_units`; range past the tower's floors → `OFFICE:bad_range`;
  differently proportioned replacement → `OFFICE:aspect`; plain replace on a grid compound with towers →
  `OFFICE:needs_import`. A viewer's call → 42501 ("Your role cannot edit this project.").
- Uploads need the server's service-role key for signed URLs (`/api/storage/upload-url`).
