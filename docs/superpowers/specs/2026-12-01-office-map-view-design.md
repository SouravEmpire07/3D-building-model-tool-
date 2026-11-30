# View in Map — design

Date: 2026-12-01 · Status: draft for the owner's approval · Branch: `3d-office-view`

## Intent

Staff should be able to see a managed-office park's detailed 3D model standing in its real surroundings. A **View in
Map** button beside *Open editor* and *Open 3D view* opens an ordinary street map. Where the park is, the map shows our
detailed model — the same towers, facades, windows and trees that *Open 3D view* draws — instead of its own drawing;
everything else stays a normal, flat street map. Manyata Tech Park is the first (and today the only) project that can
use it. It must cost nothing: the owner rejected Google Maps because it is paid.

## Goals

- **G1** A *View in Map* button on the admin project page, beside *Open 3D view*.
- **G2** A full-screen staff page showing a free street map with our detailed model exactly where the real buildings
  are (target: within about 1–2 px anywhere on screen).
- **G3** The camera behaves like *Open 3D view* — drag to pan, wheel/pinch to zoom at the pointer, rotate, change the
  angle — but panning may leave the park, so the neighbourhood can be explored.
- **G4** Towers show status as the 3D view's compound view does, updated live; clicking a tower opens *Open 3D view*
  on that tower.
- **G5** Zero cost: no API key, no account, no new dependency.

## Non-goals

- The public site. The page is staff-only until the owner asks (Manyata is still a draft).
- A "pin to map" tool for other projects. Projects without a map position show the button greyed out.
- Changing the residential maps, which use MapTiler (see *Side finding*).
- Floor and unit drill-down on the map page; that stays in *Open 3D view*.
- Satellite imagery (no free source that allows commercial use).

## Anti-goals (a failure even if it "works")

- The model visibly off its real spot, or sliding against the map while moving.
- Any lease data on the map. The page draws the same `Scene` the 3D view draws, which never carries leases.
- A new npm dependency, a 3D library, or a paid service.
- Any change to how *Open 3D view* or the editor look or behave.

## Constraints

- **Map engine:** `maplibre-gl` 5.24.0, already installed (`web/package.json` has `^5.24.0`).
- **Street map:** OpenFreeMap, style `https://tiles.openfreemap.org/styles/liberty`. Free, no key, no usage limits;
  provided as-is with no uptime promise; requires its credit line (*OpenFreeMap © OpenMapTiles Data from
  OpenStreetMap*), which MapLibre shows from the style. Everything it loads (style, vector tiles, glyphs, sprites,
  shaded relief) comes from `tiles.openfreemap.org`.
- **Security headers:** the CSP in `web/next.config.ts` applies in production only. `connect-src` must gain
  `https://tiles.openfreemap.org`, or the map works locally and is blocked on the live site. `img-src` already allows
  `https:`; `worker-src 'self' blob:` already covers MapLibre's worker.
- **Project rules (CLAUDE.md):** no 3D library; the office viewers may ease their SVG camera with hand-written
  `requestAnimationFrame` code, and `prefers-reduced-motion` turns camera moves into jumps; `next/dynamic` with
  `ssr: false` only inside a `'use client'` shell; office code layered (repository → service → page); `knowledge/`
  updated in the same commit, `node knowledge/check.mjs --strict` passing; never push without the owner's say-so.
- **Live database = production.** There are two changes:
  - Manyata's map position (one row).
  - One migration, so the editor's site edits carry the map position along, as they already carry the roads (§1b).

## Approaches considered

1. **The map follows our camera (chosen by the owner).** Our 3D view uses a camera without perspective. MapLibre can
   be made to match by narrowing its lens until perspective vanishes, then driven from our camera every frame; our
   SVG renderer draws on top, unchanged.
2. **Our model follows the map's camera.** A normal perspective map you can tilt to the horizon. Rejected: the renderer
   is built for a parallel view, and its occlusion, tree-hiding and detail logic would all need reworking — several
   times the work of approach 1, with the most risk of glitches and stutter.
3. **Plain 3D blocks drawn by the map** (`fill-extrusion`). Simplest, but not the detailed model; the owner chose
   detail.
4. **Redrawing the model in hand-written WebGL.** A second renderer from scratch. Rejected.
5. **Google Maps.** Paid. Also, Google's coverage table lists its 3D map as not available in India.

## What the spike proved (2026-12-01, throwaway page, not committed)

A standalone page drew all 34 Manyata towers with our projection over a live OpenFreeMap map driven from our camera:

| Finding | Detail |
|---|---|
| A 0.1° lens makes MapLibre parallel | `map.transform.setFov(0.1)` (clamped by MapLibre to 0.1–150°). Our projection and MapLibre's agree within **0.13 px** at the overview and **1.3 px** at worst (3 px/m close-up at the lowest angle), roofs included. Default lens: 65 px worst. |
| The tile chooser must be told | MapLibre picks tile zoom by distance, assuming perspective. With a narrow lens it chose zoom 8–12 tiles and the map went blank. Setting `calculateTileZoom = (z) => z` on each source (a typed property of MapLibre's `Source` interface) loads every tile at the centre's zoom — correct for a parallel view. |
| North–south needs converting | Manyata's seed measured a degree of latitude as 110 540 m; MapLibre's spherical Mercator uses 111 319.49 m. Uncorrected: 6.8 px error; corrected: 3.2 px at the same view (the rest is lens). |
| Setup timing | Set the lens and the tile hook on `style.load`. The `load` event waited over 6 s for the first full picture. |
| Robustness | The lens survives `map.resize()`. |
| Cost | MapLibre's frame takes about 9 ms of CPU on this machine. Animation timing in the automated browser was throttled, so smoothness must be judged on a real screen. |
| Public API (corrected after review) | The spike called the internal `map.transform.setFov`. MapLibre 5.24 has the public equivalent, `map.setVerticalFieldOfView(fov)`, with the same 0.1–150° limit. `calculateTileZoom` is a typed property of the public `Source` interface. Nothing here depends on internals. |

## Design

### 1 · The map position (data)

- Store Manyata's position in the existing `projects.geo_bounds` column — a north-up box `{west, east, south, north}`
  for the whole site frame (0…`site_plan_width` × 0…`site_plan_height` px). `lib/geo.ts` `siteToLngLat` already maps
  site pixels into it linearly.
- Manyata's frame was built from OpenStreetMap outlines (`supabase/seed/manyata/build_seed.py`): x east, y south,
  `x = (lon − LON0) · 111320 · cos(LAT0) + dx`, `y = −(lat − LAT0) · 110540 + dy`, with LAT0/LON0 = 13.0481/77.6199
  and `dx`, `dy` from `build_roads.site_frame()` (421.968, 602.284; frame 914 × 1379 m at 1 m/px). That inverse is
  linear in each axis, so a north-up box captures it exactly. Approximate corners, for sanity checks: west ≈ 77.61601,
  east ≈ 77.62444, north ≈ 13.05355, south ≈ 13.04107.
- Deliver it as a committed, re-runnable script beside the seed (it computes the corners from the seed inputs and
  writes one `update` for `manyata-tech-park`), plus a check that the stored corners match within 1e-7°.
- `map_view_enabled` stays false: it gates only the residential `/[project]/map` route.

### 1b · Keeping the map position in step with site edits (migration)

The map position says where the site's *content* is on the earth. Three editor functions move the content within the
frame or change the frame, and today none of them touches `geo_bounds`:
- `office_move_all` shifts every outline;
- `office_set_grid` resizes the blank grid;
- `office_import_site_image` rescales, shifts and replaces the frame.

All three are defined in `supabase/migrations/20261124120000_office_editor_site.sql` and
`20261130120000_office_site_roads_follow_site.sql`. One routine edit would push the model off its real spot, which is
exactly how Manyata's roads once ended up running through the buildings. The roads now follow such edits
(`private.office_roads_map`). The map position must follow them the same way.

- **Rule:** every point keeps its longitude and latitude. With per-pixel steps `ax = (east − west)/w` and
  `ay = (north − south)/h`, an edit that maps old pixels to new as `p′ = s·p + d` over a new frame `w′ × h′` sets:
  - `west′ = west − d.x·ax/s` and `east′ = west′ + w′·ax/s`;
  - `north′ = north + d.y·ay/s` and `south′ = north′ − h′·ay/s`.
- **Per function:**
  - move-all: `s = 1`, `d` = the move, same frame;
  - grid resize: `s = 1`, `d = 0`, new frame;
  - image import: the scale and shift it already applies to the outlines, plus the new frame.
- **Need nothing:** `office_replace_site_image` scales the outlines with the frame (x/w and y/h are kept), so the box
  is unchanged. `office_set_scale` changes metres per pixel, not pixels.
- Applies only when `geo_bounds` is set. Checks in the usual live-safe SQL script: written first and failing on
  today's functions, then passing after the migration.
- A future pin-to-map tool would set the position explicitly. That is out of scope here.

### 2 · From scene metres to the map (pure maths, `web/lib/office/map-frame.ts`)

- `buildScene` (`web/lib/office/scene.ts`) works in metres (site px × `site_m_per_px`) and shifts everything so the
  site box centre is the origin, but does not record the shift. Add `origin: Pt` to `Scene` — the site-metre point
  placed at the origin. Additive; nothing else reads it.
- The chain: scene metres → site px `((x + ox) / k, (y + oy) / k)` → lng/lat (`siteToLngLat`) → Web Mercator
  (`MercatorCoordinate`, or the same formula in plain code) → **map metres** = (mercator − mercator at the site centre)
  × 40 075 016.686 × cos(φ₀), φ₀ = the site centre's latitude. Map metres are what MapLibre draws evenly in every
  direction; heights stay true metres (MapLibre scales altitude the same way at φ₀).
- The page converts the scene into map metres once (towers' rings and floor and unit polygons, roads, trees; heights
  untouched), so the renderer is unchanged. For Manyata this is a ≈0.7 % north–south stretch.
- `mapCamera(cam, frame)` gives MapLibre's camera for one of ours:
  - centre = lng/lat of `groundUnderCentre(cam)` (`web/lib/office/projection.ts`);
  - zoom = log₂(`cam.zoom` × 40 075 016.686 × cos φ₀ / 512) — φ₀, not the current centre's latitude, because map
    metres are fixed at φ₀;
  - bearing = −yaw in degrees; pitch = 90° − elev in degrees.

### 3 · MapLibre setup (client only)

- On `style.load`:
  - set `calculateTileZoom = (z) => z` on every source;
  - call `map.setVerticalFieldOfView(0.1)`;
  - remove `building-3d` (it would draw Manyata's real buildings in 3D in our towers' spots);
  - extend the flat `building` layer from zoom 13–14 to every zoom (`map.setLayerZoomRange('building', 13, 24)`), so
    the map outside the park keeps its buildings flat when close up (the owner's choice, option 1). Liberty draws
    buildings above all its roads (layer 83 of 111), so the park is not masked inside the style; our SVG covers it
    (§4).
- Options: `interactive: false` (our camera drives), `maxPitch: 85` (our lowest angle needs 64.2°), `maxZoom: 24`
  (our closest zoom is about MapLibre 23.6), attribution control on and above our SVG. `maplibre-gl` stays at
  `^5.24.0`; no pin is needed.
- **Same-frame drawing:** the SVG and the map must move together, with no visible lag while dragging. Draw our SVG for
  the camera MapLibre has just rendered (its `render` event), or redraw the map synchronously after each `jumpTo`. The
  builder picks the technique and shows it holds during a fast drag.

### 4 · Page and components

- Route `web/app/(admin)/admin/(dash)/projects/[id]/office/map/page.tsx` — a server page with the same access rule
  as the 3D view page (`.../office/page.tsx`: any project member, `notFound()` at rank 0). It loads the project,
  including `geo_bounds` and the site plan size, plus the office model and scene through the existing service, and
  `notFound()`s when the project has no map position. It renders a `'use client'` shell that dynamically imports the
  map view with `ssr: false`.
- `web/components/office/map/OfficeMapView.tsx`: the MapLibre container underneath, `SvgScene` on top with a
  transparent background, and the same camera controller (`useCamera`) and pointer handling as `OfficeViewer`, with
  map-page limits:
  - zoom from city scale (MapLibre ≈ 12) to the 3D view's `ZOOM_MAX`;
  - pan within the site box grown by 3 km each side (`keepInside`);
  - angles as in the 3D view (`ELEV_MIN`…`ELEV_MAX`), yaw free;
  - opens framed like the compound view (`fitCamera`, `ELEV.compound`).
- **The park, drawn exactly like Open 3D view:**
  - Inside a park boundary, our SVG draws the 3D view's own ground and model: the pale lawn, paved aprons, our roads
    and centre lines (the same OpenStreetMap roads the map has), trees, shadows and towers. It covers the map there,
    including the map's buildings, roads and labels. Outside the boundary, the normal map shows.
  - The renderer is unchanged. The map page gives it a scene whose `site` is the park boundary, with roads and trees
    clipped to that boundary.
  - **Park boundary:** the convex hull of all tower outlines, grown outward by about 30 m with rounded corners. No new
    data is needed. Pure functions in `map-frame.ts`, or a sibling module:
    - `parkBoundary(towers, marginM)`;
    - `clipToPark(scene, boundary)`, which clips road polylines against the convex polygon (Cyrus–Beck) and keeps the
      trees inside it.
  - A real park boundary from OpenStreetMap could replace the hull later.
- **Status:** the same *Tint by availability* switch as *Open 3D view*, with the same default (off; see
  `plate-fill.ts`). Colours are kept live with `useOfficeLiveStatus`, as on the staff 3D view.
- **Tower click** → `/admin/projects/{id}/office?tower={towerId}`. `OfficeViewer` gains an optional `initialTowerId`,
  which opens focused on that tower, alongside its existing `initialUnitId`. The staff 3D view page reads `?tower=`.
- **Button** in `web/components/admin/office/OfficeManage.tsx`: *View in Map* after *Open 3D view*, same quiet style.
  Without a map position it is shown disabled, with a short note "Needs a map position".

### 5 · Credit, performance, accessibility

- The OpenFreeMap / OpenStreetMap credit stays visible and clickable above the SVG.
- Performance target: smooth dragging on a typical laptop. MapLibre costs about 9 ms a frame. If the combined frame
  is too slow, drop detail while moving (for example windows and trees) and restore it at rest.
- `prefers-reduced-motion`: camera moves jump, as in the 3D view. Keyboard and screen-reader behaviour match the 3D
  view's canvas.

## Testing

- **Unit (vitest, node):**
  - map-frame round trip (scene → map metres → lng/lat → back);
  - Manyata's stretch ≈ 1.00706;
  - `mapCamera` against the spike's numbers (centre, zoom, bearing −yaw, pitch 90° − elev);
  - Manyata's corners from the seed;
  - `parkBoundary`, which contains every tower outline with at least the margin and is convex;
  - `clipToPark`, where road pieces end on the boundary and trees outside are dropped.
- **Database:**
  - the corner check above, run on the live database after the one-row update;
  - the §1b checks (move-all, grid resize and image import each keep every point's longitude and latitude, and
    leave projects without a map position alone), failing before the migration and passing after;
  - re-run the earlier office check scripts that exercise those three functions.
- **Browser (Chrome, dev server on port 3000):**
  - alignment as in the spike, at the overview, close up and at the lowest angle, on several bearings;
  - no lag during a fast drag;
  - no console errors;
  - the credit is visible;
  - the park edge is clean, flat map buildings show outside it when close up, and no 3D map buildings appear;
  - the button is enabled for Manyata and greyed out for Demo Office Park;
  - a tower click opens the 3D view on that tower.
- **Production CSP:** a production build and start to confirm the map loads under the CSP. This needs the owner's dev
  server stopped, so ask first.

## Knowledge and notes

- `knowledge/modules/office.md`: the map page, the map frame and the park boundary.
- A new decision page, e.g. `knowledge/decisions/office-map-parallel-camera.md`, explaining the 0.1° lens, the tile
  hook, the north–south conversion and why the map position follows site edits.
- `knowledge/tables/public.projects.md` (or wherever `geo_bounds` is described): office projects use it too, and the
  editor keeps it in step.
- One or two lines in `CLAUDE.md` under Known Gotchas: the office map needs the narrow lens *and*
  `calculateTileZoom = z`, or the tiles go blank.

## Suggested phases (for the plan)

1. Data and maths: Manyata's map position, the §1b migration and its checks, `Scene.origin`, `map-frame.ts`, tests.
2. The map page: MapLibre setup, same-frame sync, park boundary and clipping, limits, tower hand-over, CSP.
3. The button, browser checks, knowledge, CLAUDE.md note.

## Side finding (not part of this work)

MapTiler's terms limit its free plan to non-commercial use. If the key behind the live residential maps is on the free
plan, those maps may need a paid plan or a move to OpenFreeMap. This is the owner's decision, separate from this work.

## Calls I made (for the owner to check)

1. Staff-only page; the public site later, on request.
2. Inside the park, everything is exactly as in *Open 3D view* (pale lawn, our roads, trees, towers) and covers the map
   there, labels included. The park's edge is the outline of all towers plus about 30 m.
3. A greyed-out button with a note for projects without a map position.
4. Clicking a tower opens *Open 3D view* on that tower.
5. Panning up to about 3 km around the park; zooming out to city scale.
6. The map position follows the editor's site edits (move-all, grid resize, image import), as the roads do. This means
   one production migration (§1b).
7. Status shows through the same *Tint by availability* switch as *Open 3D view*, starting off.

## Settled with the owner (2026-12-01)

**Which buildings the street map draws.** OpenFreeMap's style draws flat buildings only at zoom 13–14, and from zoom
14 up only its 3D layer, which has to go. The options were:
- **A.** Flat buildings outside the park, only our model inside.
- **B.** Flat buildings everywhere, including about 20 unmodelled buildings in the park, such as the four multi-storey
  car parks.
- **C.** No buildings close up.

The owner chose **A**. It is built as §3 (flat buildings at every zoom) plus §4 (the park drawn like Open 3D view
inside the boundary).

## Left to the builder

- The same-frame drawing technique (render event or synchronous redraw), provided no lag shows.
- Detail-while-moving reductions, only if measurements call for them.
- File names inside the new `components/office/map/` folder.
