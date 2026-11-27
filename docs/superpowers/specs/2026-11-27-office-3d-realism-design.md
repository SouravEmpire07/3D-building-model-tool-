# Office 3D view — taller-feeling, realistic buildings (short design)

Status: draft for the owner's approval (27 Nov 2026). Branch `3d-office-view`.

## Intent

For client demos the Manyata 3D view should look impressive: buildings should feel tall and read as real office
buildings, not grey blocks — while every height stays true (owner, 27 Nov: "lower camera angle and better facades").

## Goals

1. **Lower camera** in the compound and tower views: about 40° down instead of ~58° (`ELEV.compound` 1.02 → ~0.70,
   `ELEV.tower` 1.06 → ~0.75 rad, within `ELEV_MIN` 0.62). Floor and unit views stay as they are (top-down plans).
2. **Facades** on every visible wall: a thin slab line at each floor, and per floor a window band (inset quad, glass
   tint with a lighter top edge for a hint of reflection).
3. **Directional light**: wall shade varies smoothly with how squarely the wall faces a fixed sun direction (replaces
   the two-step `wall` / `wall2` greys); roofs get a light tone and a thin parapet edge.
4. **Ground shadows**: each tower casts a soft, semi-transparent shadow (its footprint pushed along the sun direction by
   a distance proportional to its height), drawn under the buildings.
5. **Sky**: a gentle vertical gradient behind the scene (ivory at the horizon to a pale blue-grey above), so the ground
   plane sits in a space rather than on a flat page.
6. **Level of detail**: window bands fade out when a building is small on screen, so 34 towers stay smooth.
7. **Zoom where you point** (owner, 27 Nov: "make sure that I can zoom anywhere"): the mouse wheel zooms toward the point
   under the cursor, and a pinch toward the midpoint between the two fingers — the spot under the pointer stays put, as
   in online maps. Today both zoom about the screen centre only. A pure `zoomAt(cam, viewport, screenX, screenY,
   factor)` keeps the projected point under (screenX, screenY) fixed by adjusting `tx`/`ty`; unit-tested.

## Non-goals

- Changing any real height, footprint or floor count; photo textures; trees, cars or street furniture.
- Changing the floor/unit plan views, status colours, picking, labels, the editor pad, or any data.

## Anti-goals

- Taller-than-real buildings (misleading in a sales tool).
- A slower view: no frame-rate drop on Manyata on a normal laptop.
- Any click target changing: window and shadow paths never take clicks (`pointer-events: none`).
- Status colours or the azure selection colour being tinted by the new lighting.

## Constraints

- SVG only, hand-written (CLAUDE.md: no Three.js, canvas or animation library; the owner-authorised exception is the
  camera easing only). Changes stay in `components/office/renderer/` and `lib/office/` (pure maths, unit-tested).
- `prefers-reduced-motion` behaviour unchanged.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **Chosen** | Draw facades, light, shadows and sky in the existing SVG renderer; lower the camera | Fits the rules; impressive enough for demos; cheap to render |
| | Photo facade textures as SVG patterns | SVG cannot map an image onto a wall seen at an angle — skewed, heavy |
| | A WebGL/3D engine | Best realism, but banned by the project rules |

## Decisions

| # | Decision | By |
|---|---|---|
| R1 | Keep true heights; lower camera + facades instead of exaggeration | Owner |
| R2 | Compound ~40°, tower ~43° down; floor/unit views unchanged | My call |
| R3 | One fixed sun from the south-west, matching the existing "strong" wall side, so the lit faces stay familiar | My call |
| R4 | Window bands fade out below ~6 px floor height on screen | My call |
| R5 | Same look on staff and public pages (they share the renderer) | My call |
| R6 | Zoom toward the cursor / pinch midpoint in every view (compound, tower, floor, unit) | Owner |

## Checks

Browser: Manyata compound, tower and floor views before/after screenshots; buildings read taller, facades and shadows
visible, status colours and selection unchanged; clicking towers, floors and units still works; orbit and zoom stay
smooth; zooming with the cursor over a corner building zooms into that building, not the centre. Unit tests for the new pure maths (wall shade from facing, shadow offset, window band quads, LOD threshold, `zoomAt` keeps the point under the cursor fixed at zoom limits too).
Tests, typecheck, build (public pages still `●`), knowledge base updated.

## Left to the builder

Exact colours, band proportions, shadow length factor and opacity, gradient stops — tuned by eye on Manyata.
