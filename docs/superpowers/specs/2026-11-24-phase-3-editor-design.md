# Phase 3 — Managed-office editor: site, buildings, towers, floors

Status: draft for the owner's approval (24 Nov 2026). Branch `3d-office-view`.
Builds on: `docs/managed-office/` (vision, architecture, schema, decisions 1–32) and Phase 2
(viewer, scene, renderer, Manyata demo).

## Intent

An operator builds a compound's 3D model themselves: sets up the site, groups towers into
buildings, draws each tower's outline and floors, and sees it in the 3D view. Today the only
way to get a model in is a hand-written seed (the Manyata demo). Phase 3 makes the model
editable from the admin; Phase 4 adds units, status and leases on top.

Why it matters: every real compound the owner onboards needs this. The owner's compounds
include podium-and-tower buildings, so a tower must be able to change shape and floor height
as it rises — a uniform extrusion is not enough (owner, 24 Nov 2026).

## Goals

1. **One workspace** (owner's choice): a full-screen page where one large pad always shows the
   whole compound; clicking a tower selects it; forms sit in a side panel; a button opens the
   3D view.
2. **Site:** a blank metric grid (width × height in metres) or an uploaded site plan; scale set
   by two clicks on the plan plus a typed real distance.
3. **Buildings:** create, rename, reorder, delete named groups of towers (`blocks` +
   `office_blocks`).
4. **Towers:** draw the base outline by preset (rectangle; L-shape) with typed width, depth and
   angle, placed by a click, then editable corner by corner — or by tracing over the plan.
   Name, building, floor count (basements + above ground), default floor height.
5. **Floors:** generated from the tower's counts; labels editable; per-range overrides of
   **outline** and **floor height** ("floors 3–12 use this shape", "G–2 are 5 m"); a plan image
   per floor.
6. **Level details:** the placeholder fields at building, tower and floor level (decision 26).
7. **3D follows the data:** each floor is drawn with its own outline and stacked at its real
   height, in the staff viewer (and, later, the public one).

## Non-goals

- Units, status, leases (Phase 4). The pad is built so Phase 4 can reuse it on floor plans.
- Public office page (Phase 5).
- Curved outlines, multi-step undo history, several people editing one compound at once
  (last save wins), editing on a phone (decision: the editor is desktop-only).

## Anti-goals (failure even if it "works")

- The Manyata demo changes by accident. All Phase 3 checks run on a separate test project.
- Anything residential changes behaviour (structure editor, polygon editor, maps).
- A new dependency, or Supabase code outside a repository file (decision 20).
- Deleting units silently: `floors → units` and `floors → unit_shapes` cascade in the database,
  so the editor must refuse any change that would remove a floor that has units.

## Constraints (from the project rules)

- Layered code: screen → `'use server'` action → service (rules, unit-tested with a fake repo)
  → repository (the only Supabase code), on the request client so RLS applies.
- Edits need `can_write_project` (rank ≥ 2). Viewers (rank 1) get the workspace read-only.
- Coordinates: site pixels, origin top-left, y down (no flips). Metres = px ×
  `office_projects.site_m_per_px`. Floor plan pixels map onto the bounding box of **that
  floor's** outline.
- Uploads: `FileUpload` with signed URLs under `{companyId}/…`, cache-busted, dimensions read
  with `lib/image-dims.ts`.
- Migrations go straight to live; checks inside rolled-back transactions (decision 24).
- Admin pages: no animation library; selection colour azure `#38b6ff`; ivory palette.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **Chosen** | **New SVG pad** in site pixels with pan/zoom, plan image or grid underneath, all towers drawn, draggable corners; reuses `lib/office/geometry.ts` | Built for this job; Phase 4 reuses it on floor plans. Most new code |
| | Reuse Leaflet (as the residential mapping editor) | Pan/zoom/image free, but y-flip and residential assumptions; the plan docs already set it aside |
| | Edit inside the 3D view looking straight down | One picture for edit and preview, but dragging through a projection is fiddly and the top-down view is not a true plan |

Layout chosen by the owner: one workspace (over a page of per-tower steps), because placing a
tower needs its neighbours in view and a compound can have 30+ towers.

## Decisions taken in the conversation

| # | Decision | By |
|---|---|---|
| D1 | One full-screen workspace, its own route, opened from the manage screen | Owner (layout); route is my call |
| D2 | Upper floors can have their own outline | Owner |
| D3 | Floors can have their own height; default = the tower's | Owner (accepted recommendation) |
| D4 | New SVG pad | Owner |
| D5 | Presets land where clicked, with width / depth / angle fields, then become an editable outline | My call |
| D6 | Scale by two clicks on the plan + typed distance | My call |
| D7 | Basements can be generated; kept in the data, not drawn in 3D (as Phase 2) | My call |
| D8 | Overrides are set by floor range; each floor in the range stores its own outline / height (explicit, no inheritance at read time). A floor without its own outline uses the tower's base outline; without its own height, the tower's | My call |
| D9 | Upper outlines may extend past the floors below (cantilevers); no containment rule | My call |
| D10 | Save per tower / per floor range / per site change — no separate "publish model" step | My call |
| D11 | Removing floors that have units is refused (in line with decision 25) | My call |
| D12 | Bringing a plan image into a grid compound that already has towers is ONE flow, saved at the end: upload → calibrate → outlines converted by their metres → Move all → Save. Nothing is stored half-way | My call (after the builder check) |
| D13 | Whether the scale has been calibrated is stored (`office_projects.site_scale_calibrated`), so the "scale is a guess" note survives a reload | My call (after the builder check) |
| D14 | When a floor's outline changes and the floor has units: without a plan image, its plan size is recomputed and the unit shapes rescaled with it (keeps 0.1 m resolution); with a plan image, the image and its units stretch with the new outline (they stay registered to each other) and the editor warns when the shape's proportions change noticeably | My call (after the builder check) |
| D15 | A tower can be marked as an amenity (no lettable floors), as the demo's Hiltons and convention centre are; new floors are type `office` | My call (after the builder check) |

## The design

### Data

- **New columns (one additive migration):**
  - `office_floors.floor_height_m numeric null check (floor_height_m > 0)`. Null = use
    `buildings.floor_height_m`.
  - `office_projects.site_scale_calibrated boolean not null default false` (D13). Set true by a
    two-click calibration and by a blank grid (its size is typed in metres, so its scale is
    exact). The Manyata demo stays false — it was built on a 1 m/px grid from map outlines.
- **Per-floor outline:** the existing `floors.outline jsonb` (site pixels, like
  `buildings.footprint`). Null everywhere today; the residential map only reads it when a
  building has no footprint, which an office tower always has.
- **Base outline:** `buildings.footprint`. **Default height:** `buildings.floor_height_m`.
- **Floor plan size for a floor without an image:** 10 px per metre of that floor's outline
  bounding box (`ceil`), so Phase 4 shapes have 0.1 m resolution. With an image: the image's
  natural size (as residential).
- **Multi-row writes are atomic** (one database function each, `SECURITY INVOKER` like
  `office_create_project`): create a tower with its floors and office rows; apply a floor-range
  override; replace the site image (rescale every footprint and floor outline plus the scale).
  The builder may add more where a write spans rows.
- Deleting a building ungroups its towers (`buildings.block_id` is `ON DELETE SET NULL`).
  Deleting a tower or floors is refused while any of its floors has units.

### Site

- **Blank grid:** typed width × height in metres; stored as `site_plan_width/height` in pixels at
  the current scale (default 0.1 m/px).
- **Upload a plan:** natural size becomes the site size; then the operator sets the scale (two
  clicks + distance). Until calibrated, the panel says the scale is a guess.
- **Two kinds of scale change, never mixed:**
  - **Calibrating the plan the outlines were drawn on** keeps them where they are on the
    drawing (pixels unchanged); their size in metres changes. Correct: they were traced on it.
  - **Bringing in a first image over a grid compound** (D12) keeps their metres: they were drawn
    at true size, so after calibration their pixels are recomputed (metres ÷ new scale) from
    the top-left, then Move all lines them up. Image, new scale, calibrated flag and converted
    outlines are saved together in one database function; cancelling leaves the grid as it was.
- **Replacing the plan image** (same area, any resolution): footprints, floor outlines and the
  scale are rescaled together so outlines stay on the drawing and keep their metre size.
- **Move all** (used in that flow, and available any time) drags every outline together.
  Rotating or scaling the whole set is out of scope.
- A replacement image must have the same proportions as the current one (within 1%); one scale
  number cannot absorb two different stretches, so a differently proportioned image is refused
  with a message saying why.

### Workspace

```
┌ Manyata Tech Park · Editor ─────────────────── [Open 3D view] ┐
│ [Select] [Rectangle] [L-shape] [Trace] [Move all] [Scale]      │
├───────────────────────────────────────────┬────────────────────┤
│                                           │ Site │ Tower │ Floors
│   pad: plan image or metric grid,         │ Teak               │
│   every tower outline, selected in azure, │ Building: Pine…    │
│   pan (drag empty), wheel zoom            │ Floors: B1 + G–8   │
│                                           │ Height: 3.8 m      │
│                                           │ [Save] [Delete]    │
└───────────────────────────────────────────┴────────────────────┘
```

- Route `/admin/projects/[id]/office/edit` (staff pages: `requireMember`, `managed_office`
  only, rank 0 → 404). The manage screen's steps link into it.
- **Pad interactions:** click a tower to select; drag a corner to move it; click an edge to add a
  corner; select a corner + Delete to remove it (minimum 3); Trace: click points, click the first
  point or Enter to close, Backspace undoes the last point, Escape cancels. Rectangle / L-shape:
  click to place, then fields for width, depth (L: arm widths) and angle. Outlines are checked
  before saving: at least 3 corners, no self-crossing, positive area.
- **Floor overrides on the pad:** when a floor range is being edited, the pad shows that range's
  outline, with the base outline as a faint ghost; "Start from base outline" copies it.
- Read-only for viewers: everything visible, no tools, no Save.

### 3D

- `buildScene` gives each floor its own ring (own outline or the base) and its bottom/top
  altitude from cumulative heights of the floors below (levels ≥ 0).
- Any change that moves a floor's outline bounding box (a base-corner drag, a range override,
  "Start from base outline", Move all) follows D14 for that floor's plan size, unit shapes and
  image. Move all and recalibration move or rescale the box uniformly, so they need no warning. The renderer draws walls
  and plates per floor instead of one extrusion per tower; wall culling and back-to-front order
  work per floor slab. Floor plans and units map onto their floor's own ring.
- The Manyata demo must look the same as before (no outlines or heights set there).

## Checks (definition of done)

From the plan: a 20 × 30 m rectangle and an L-shape come out the right size in the model; trace
a tower over an uploaded site plan; replace the site image and outlines stay in place.
Added: a podium tower (G–2 at 5 m with a wide outline, 3–12 narrower) looks right in 3D;
removing a floor with units is refused; a viewer sees the workspace read-only; the Manyata demo
renders unchanged; knowledge base and docs updated; `pnpm test`, typecheck, build and
`node knowledge/check.mjs --strict` pass. Checks use a separate test project in the Office Demo
company, removed afterwards.

## Left to the builder

Component split inside `components/admin/office/` (the architecture's `SiteSetup`, `ShapePad`,
`TowerPanel`, `OfficeFloorList`, `LevelDetails` are the starting names); pad zoom limits and
handle sizes; snapping (a grid snap is welcome, not required); exact database function
signatures; how the side panel is tabbed; wording of messages.
