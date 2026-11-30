---
id: decisions/office-map-parallel-camera
type: decision
title: View in Map drives a parallel MapLibre map from our own office camera
summary: The staff View in Map page puts the unchanged SVG park model on a free OpenFreeMap street map by narrowing MapLibre's lens to 0.1° and mirroring our camera onto it every frame; four details are load-bearing.
files: [web/components/office/map/, web/lib/office/map-frame.ts, web/lib/office/park.ts, supabase/migrations/20261201130000_office_geo_follows_site.sql]
depends_on: [modules/office, modules/project-map]
updated: 2026-12-01
---

# View in Map: a parallel map under our camera

## Decision
The managed-office 3D view draws with an orthographic camera (no perspective), and the owner wanted that detailed
model, not plain map blocks, standing on a real street map. They rejected Google Maps for cost (Google's 3D map is
also not offered in India). So instead of reworking our renderer for a perspective camera, the MAP follows OUR camera:
- MapLibre is given a 0.1° lens, which makes it effectively parallel.
- Every camera frame jumps it to `mapCamera(cam, frame)`: centre under the viewport, `zoom = log2(px per metre ·
  C · cos φ0 / 512)`, bearing `−yaw`, pitch `90° − elev`.
- The SVG renderer draws on top, unchanged.

A throwaway spike (1 Dec 2026) measured MapLibre's projection against ours: 0.13 px apart at the overview and 1.3 px
at worst close up (65 px with MapLibre's default lens).

The street map is OpenFreeMap (free, no key, no limits, best-effort service; credit OpenFreeMap / OpenMapTiles /
OpenStreetMap). MapTiler, used by the residential maps, is free only for non-commercial use.

## Load-bearing details (do not "simplify")
1. **The lens AND the tile hook.** `map.setVerticalFieldOfView(0.1)` alone blanks the map: MapLibre picks tile
   detail by distance, assuming perspective, and at a narrow lens it loads zoom 8–12 tiles that draw nothing at
   street level. `source.calculateTileZoom = (z) => z` on every source fixes it, because without perspective every
   tile is as near as the centre. Both live in `components/office/map/parallel-map.ts`, on `style.load`.
2. **Map metres.** Our scene is in site metres; the map draws evenly only in Web Mercator metres at the reference
   latitude. `lib/office/map-frame.ts` converts the scene ONCE: scene metres → site px → lng/lat (the north-up
   `geo_bounds` box) → Mercator → map metres. Manyata's seed measured a degree of latitude as 110 540 m where the map
   uses 111 319.49 m. Skipping the conversion leaves towers up to ~7 px off; with it they land on the map's own
   buildings.
3. **The park mask.** The renderer paints its lawn at 0.95 opacity, which suits the sky behind the 3D view. On the
   map, labels ghosted through it. A lawn-coloured GeoJSON fill of the park outline is the top map layer, so inside
   the park only our model shows (the owner's choice); outside, the map keeps its flat buildings at every zoom, and its
   3D building layer is removed.
4. **The map position follows site edits.** `geo_bounds` describes where the site's content is on the earth.
   `office_move_all`, `office_set_grid` and `office_import_site_image` map it through `private.office_geo_map`,
   exactly as they map the roads, so every point keeps its longitude and latitude. Replace-image and set-scale need
   nothing.

## Consequences
- **Camera:** the map page moves the way Open 3D view does (pan, wheel/pinch zoom, Shift- or right-drag to turn and
  tilt within `ELEV_MIN`…`ELEV_MAX`), not like a normal map app. There is no tilting to the horizon and no
  perspective.
- **Cost:** each frame costs our SVG render plus one synchronous MapLibre redraw (about 8 ms on the dev machine),
  batched to once per task.
- **Which projects:** a project needs `geo_bounds` and a site frame size (`hasMapPosition`). Manyata's comes from its
  seed (`supabase/seed/manyata/build_geo.py`). Other projects would need a pin-to-map step with rotation, which is not
  built.
