# 1. Brainstorm

## The request

Build an application where an operator manually creates 3D models like the "Compound to Unit" reference, enters data at building, tower, floor and unit level for managed office space, shows availability in different colours, and keeps the whole thing easy to navigate. Use Xplore-PDIM v2 as the base, without breaking it.

## What the base code is

Xplore-PDIM v2 ("BookSFT") is a multi-company sales tool for **residential** developers (flats and plots), built with Next.js 16, React 19 and Supabase. A company creates a project, adds towers, floors and units, and a public site shows availability.

It already has much of what we need:

| Need | What exists |
|---|---|
| Companies, logins, roles | `companies`, `members`, `project_members` (viewer / editor / admin) |
| The hierarchy | `projects → blocks → buildings → floors → units`, plus `unit_shapes` for drawn outlines |
| Geometry for a block tower | `buildings.footprint`, `buildings.floor_height_m`, `floors.level` |
| A 3D drill-down | `web/components/map/ProjectMap.tsx`, drawn on a MapLibre map |
| Uploads | Signed-URL upload flow in `components/admin/FileUpload.tsx` and `lib/storage.ts` |
| Live status updates | Supabase Realtime in `SitePlanViewer.tsx` |

It lacks everything office-specific: no lease, client, seat or rent-per-month data, and its five statuses (available, negotiation, booked, sold, blocked) are sales stages.

## What the reference is

"Compound to Unit" is a single page that draws a compound of block towers and lets you click tower → floor → unit. Reading its source showed:

- It uses **no 3D library**. Everything is plain SVG.
- Each building is authored as only an outline, a floor count and a floor height (3.2 m). All 3D is computed from those.
- The camera has two angles (turn and tilt) and a zoom. Dragging orbits, scrolling zooms.
- Clicking a floor flattens the view into a floor plan with units filled in status colour.
- It has a breadcrumb, a floor selector with a status bar per floor, a unit card, a legend, a "tint by availability" toggle, and Escape to step back.

## The core idea

**The 3D model is drawn, not stored.** A tower is outline × floor count × floor height, and the existing tables already hold exactly those. So "building a 3D model" means the operator draws an outline and fills in a form; the picture is computed every time it is shown.

This also gives the level mapping for free:

| Requested level | Existing table | Drawn in 3D? |
|---|---|---|
| Compound | `projects` | Yes, the ground outline |
| Building | `blocks` (a named group of towers) | No; a grouping and a data level |
| Tower | `buildings` (kind `tower`) | Yes, the extruded block |
| Floor | `floors` | Yes, one plate per floor |
| Unit | `units` + `unit_shapes` | Yes, a coloured shape on the floor |

## Options considered

### Where the feature lives

| Option | Verdict |
|---|---|
| **New project type inside the app** | **Chosen.** Reuses logins, roles, hierarchy tables and admin patterns. Residential keeps working |
| Separate app on the same database | More screens to build, two apps to deploy |
| Fully separate product | Duplicates everything and loses future fixes to the base |

### How the model is drawn

| | SVG (as in the reference) | Three.js |
|---|---|---|
| Look | Identical to the reference | Same blocks plus perspective, lighting, shadows |
| Shapes | Any outline extruded straight up | Also curves, setbacks, sloped roofs, imported models |
| Depth | Sorted back-to-front; can mis-draw towers that wrap around each other | Always correct |
| Size limit | A few thousand shapes on screen | Tens of thousands |
| Labels and clicks | Free with SVG | Extra code |
| Effect on base | No dependency, no rule change | New dependency, CLAUDE.md rule change |
| Effort | Small: port about 600 working lines | Roughly 2–3× |

**Chosen: SVG**, behind a small renderer boundary. The entered data is the same either way, so Three.js can replace the drawing layer later without touching the database or the editor.

The existing MapLibre drill-down was not chosen because it needs every project placed at a real map location, which a hand-built model should not require.

### Seats

| Option | Verdict |
|---|---|
| **Seats as counts** | **Chosen.** One shape per suite or seating area with capacity and occupied count |
| Every desk drawn | Hundreds of shapes per floor to place by hand; pushes toward Three.js |

The schema leaves room to add individual desks later as a child table.

### Editor

Both a blank metric grid with preset shapes (rectangle, L-shape, typed width and depth) and tracing over an uploaded plan image.

## Why a new drawing pad rather than the existing editors

The existing `StructureEditor`, `FootprintPad`, `FloorList` and `PolygonEditor` are tied to residential ideas: sales phases, possession dates, generating 2BHK flats, rectangle-only footprints, and a required background image. Adapting them means editing the residential files we want left alone. One new `ShapePad` covers towers and units, grid and image.
