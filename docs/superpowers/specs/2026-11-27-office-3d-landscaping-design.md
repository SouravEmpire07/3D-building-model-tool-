# Office 3D view — landscaping, round 2 of 2 (short design)

Status: draft for the owner's approval (27 Nov 2026). Branch `3d-office-view`. Follows
`2026-11-27-office-3d-building-detail-design.md` (round 1: the buildings).

## Intent

Client demos: the buildings now look real but stand on a flat beige sheet. Round 2 gives them a campus to stand on.
Owner (27 Nov): "make the 3d model more realistic", approach 1 — generated landscaping; then "take the road info
from the internet" — real roads, not invented ones.

## Goals

1. **Lawn**: the site ground becomes a pale, muted green.
2. **Paved aprons**: light paving about 6 m wide around every building, following its outline.
3. **Roads**:
   - **Real roads where the site's map position is known.** Manyata's outlines came from OpenStreetMap through a
     known projection (`supabase/seed/manyata/build_seed.py`), so its roads come from the same source through the
     same projection and line up with the buildings. Checked 27 Nov: 338 ways touch the 914 × 1379 m site, about
     35 km of drivable road (service, residential, tertiary, trunk). Drawn by class: main roads wider than service
     lanes; footways as thin paths; tunnels, proposed and under-construction ways left out.
   - **Fallback: one perimeter road** about 7 m wide just inside the site boundary, for a project with no road data
     (Demo Office Park today).
   - A thin dashed centre line on the wider roads, only when zoomed in.
4. **Trees**: rows along the roads (about every 14 m, both sides where there is room) and loose scatter on open lawn.
   Canopy 5–8 m across, 6–10 m tall, two greens, a small ground shadow. Placed from a stable hash, so the same site
   always gets the same trees.
5. **Correct depth**: a tree in front of a building is drawn in front of it; a tree behind is hidden by it.
6. **Light overview**: trees and the road line disappear when they would be only a few pixels on screen.

## Non-goals

- Parking, gates, water, real lawns and real tree positions (the lawn and trees stay generated).
- An editor control or an "import roads" button. Road data is loaded by a seed script for now; a general import
  needs every project to know its map position and north direction, which belongs with the parked map idea.
- Fetching map data while a page loads: roads are stored once, never requested from the visitor's browser.
- A real site image laid on the ground (approach 2; can be added later on top of this).
- Cars, people, street furniture. Any editor control for landscaping.
- Changing heights, footprints, status colours, picking, the camera or the plan views.

## Anti-goals

- A lawn green that can be mistaken for the Available status green: the lawn is pale and greyed, and in the floor and
  unit plan views the ground goes back to today's neutral tone, so a plan never sits on green.
- Trees inside or touching a building, on its apron or on the road.
- Landscaping that takes clicks (`pointer-events: none` throughout).
- A slower Manyata overview.

## Constraints

SVG only, hand-written (CLAUDE.md). Pure rules in `web/lib/office/landscape.ts` with unit tests; drawing in
`web/components/office/renderer/svg-renderer.ts`. Same look on staff and public pages (shared renderer).

- **Storage**: one new nullable column, `office_projects.site_roads` (jsonb: a list of road centre lines in site
  pixels, each with a class), added by a migration on the live database. Not sensitive; it follows the row's
  existing read rules. `buildScene` turns it into metres like every other outline.
- **Source and licence**: OpenStreetMap, licensed ODbL — free to use with credit. The 3D view shows a small
  "© OpenStreetMap contributors" line whenever a project's roads come from it. Google Maps road data is not used:
  its terms do not allow copying it.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **Chosen** | Generated landscaping (lawn, aprons, perimeter road, trees) | No setup, works on Manyata today; not the real layout |
| | Real site image on the ground | True to life; needs a suitable image per project, and Manyata has none |

## Decisions

| # | Decision | By |
|---|---|---|
| L1 | Generated landscaping now; a real ground image possibly later | Owner |
| L2 | Real roads from OpenStreetMap where the site's map position is known; one perimeter road otherwise; never invented internal roads | Owner (real roads) / my call (fallback) |
| L3 | Sizes: apron ~6 m, fallback road ~7 m, trees every ~14 m along roads, canopy 5–8 m, height 6–10 m; at most 400 trees per site | My call |
| L4 | Pale greyed lawn; neutral ground in the floor and unit plan views | My call |
| L5 | Trees are painted in depth order together with the buildings | My call |
| L6 | Roads stored in `office_projects.site_roads`; loaded for Manyata by a seed script; credit line on the view | My call |

## Checks

Unit tests: no tree inside or within the clearance of any building outline or on a road; the same site gives the
same trees twice; the tree count stays under the cap on a very large site; the fallback road stays inside the site;
stored roads are clipped to the site and bad road data is ignored, not fatal; trees fall into the right depth slot
between buildings. Database: the new column exists, is null for Demo Office Park and filled for Manyata, and the
existing office check scripts still pass. Browser on Manyata: roads run between the buildings where the real ones do
and the credit line shows. Browser on Manyata and Demo Office Park: lawn, aprons, road and trees
visible; trees in front of and behind buildings correct while orbiting; tint and selection colours unchanged; clicks
unchanged; plan views on neutral ground; overview smooth. Tests, typecheck, knowledge base.

## Left to the builder

Exact colours, tree density on open lawn, fade thresholds, and how the road follows a site outline that is not a
rectangle.
