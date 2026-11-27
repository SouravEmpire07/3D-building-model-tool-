# Office 3D view — landscaping, round 2 of 2 (short design)

Status: draft for the owner's approval (27 Nov 2026). Branch `3d-office-view`. Follows
`2026-11-27-office-3d-building-detail-design.md` (round 1: the buildings).

## Intent

Client demos: the buildings now look real but stand on a flat beige sheet. Round 2 gives them a campus to stand on.
Owner (27 Nov): "make the 3d model more realistic", approach 1 — generated landscaping.

## Goals

1. **Lawn**: the site ground becomes a pale, muted green.
2. **Paved aprons**: light paving about 6 m wide around every building, following its outline.
3. **Perimeter road**: one road about 7 m wide running just inside the site boundary, with a thin dashed centre line
   that shows only when zoomed in.
4. **Trees**: a row along the inner side of the road (about every 14 m) and loose scatter on open lawn. Canopy 5–8 m
   across, 6–10 m tall, two greens, a small ground shadow. Placed from a stable hash, so the same site always gets
   the same trees.
5. **Correct depth**: a tree in front of a building is drawn in front of it; a tree behind is hidden by it.
6. **Light overview**: trees and the road line disappear when they would be only a few pixels on screen.

## Non-goals

- The real campus layout: internal roads, parking, gates, water. Internal roads would be guesses, so none are drawn.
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

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **Chosen** | Generated landscaping (lawn, aprons, perimeter road, trees) | No setup, works on Manyata today; not the real layout |
| | Real site image on the ground | True to life; needs a suitable image per project, and Manyata has none |

## Decisions

| # | Decision | By |
|---|---|---|
| L1 | Generated landscaping now; a real ground image possibly later | Owner |
| L2 | Perimeter road only, no invented internal roads | My call |
| L3 | Sizes: apron ~6 m, road ~7 m, trees every ~14 m along the road, canopy 5–8 m, height 6–10 m; at most 400 trees per site | My call |
| L4 | Pale greyed lawn; neutral ground in the floor and unit plan views | My call |
| L5 | Trees are painted in depth order together with the buildings | My call |

## Checks

Unit tests: no tree inside or within the clearance of any building outline or on the road; the same site gives the
same trees twice; the tree count stays under the cap on a very large site; the road stays inside the site; trees fall
into the right depth slot between buildings. Browser on Manyata and Demo Office Park: lawn, aprons, road and trees
visible; trees in front of and behind buildings correct while orbiting; tint and selection colours unchanged; clicks
unchanged; plan views on neutral ground; overview smooth. Tests, typecheck, knowledge base.

## Left to the builder

Exact colours, tree density on open lawn, fade thresholds, and how the road follows a site outline that is not a
rectangle.
