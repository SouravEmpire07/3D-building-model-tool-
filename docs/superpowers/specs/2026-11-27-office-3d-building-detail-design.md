# Office 3D view — building detail, round 1 of 2 (short design)

Status: draft for the owner's approval (27 Nov 2026). Branch `3d-office-view`. Follows
`2026-11-27-office-3d-realism-design.md` (true heights, lit facades, shadows, zoom at pointer).

## Intent

Client demos: make each Manyata building look like a distinct real building up close. Owner (27 Nov): "both,
buildings first" — this is round 1 (the buildings); round 2 (lawns, trees, roads) follows separately.

## Goals

1. **Facade styles, chosen automatically** (owner: option 1). Three styles:
   - **blue glass** — cool blue-grey walls, blue glass bands;
   - **green glass** — grey-green walls, green-tinted glass;
   - **cream stone** — warm cream walls, narrower dark strip windows.
   A building whose name contains hotel, Hilton, Inn or Convention gets **stone**; every other building gets a style
   from a stable hash of its id (about half blue, a third green, the rest stone). The same building always gets the
   same style.
2. **Mullions**: thin vertical frames about every 3 m inside each glass band.
3. **Lobby**: the ground floor's glass band is taller and darker (an entrance level).
4. **Rooftop plant**: two or three small boxes (plant room, water tank) on each building's top roof, drawn as small lit
   prisms, placed inside the roof outline from a stable hash.
5. All new detail appears only when zoomed in enough to see it (same rule as the window bands), so the overview stays light.

## Non-goals

- Lawns, trees, roads (round 2). A per-building facade setting in the editor (later; option 2 can be added on top).
- Changing heights, footprints, floors, status colours, picking or the plan views.

## Anti-goals

- Tinted or highlighted floors taking a facade colour: they keep the exact status / azure colour, no glass, no mullions
  (unchanged rule from the realism work).
- Rooftop boxes that take clicks or poke outside a roof.
- A slower overview: details hidden below the zoom threshold.

## Constraints

SVG only, hand-written (CLAUDE.md). Pure rules in `lib/office/` with unit tests; drawing in
`components/office/renderer/svg-renderer.ts`.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **Chosen** | Automatic style per building (name rule + stable hash) | No setup, quick; not an exact match to the real buildings |
| | Per-building setting in the editor | True to life; needs a database field, an editor control and 34 manual picks — can be added later on top |

## Decisions

| # | Decision | By |
|---|---|---|
| D1 | Automatic styles now; editor setting possibly later | Owner |
| D2 | Hotel / Hilton / Inn / Convention → stone; others by stable hash (≈ 50% blue, 30% green, 20% stone) | My call |
| D3 | Mullions every ~3 m; lobby band taller and darker; 2–3 roof boxes 2–4 m tall | My call |
| D4 | Detail shown from the same on-screen size threshold as the window bands | My call |

## Checks

Unit tests: style rule (name rule, stable hash, distribution), mullion positions along a wall, roof boxes inside the
outline. Browser on Manyata: buildings visibly differ (blue / green / stone; Hilton and Convention Centre in stone),
mullions and lobby visible on zoom, roof boxes visible, tint and selection colours unchanged, clicks unchanged, overview
smooth. Tests, typecheck, build, knowledge base.

## Left to the builder

Exact colours, band proportions, box sizes and positions within the stated rules.
