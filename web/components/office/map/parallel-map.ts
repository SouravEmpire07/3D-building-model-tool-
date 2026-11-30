/**
 * MapLibre set up to match our office camera (View in Map, design docs/superpowers/specs/2026-12-01-office-map-view-design.md §3).
 *
 * Our 3D view has no perspective, so the street map must have none either: a 0.1° lens makes MapLibre effectively
 * parallel (the spike measured our projection and MapLibre's within 0.13 px at the overview, 1.3 px close up).
 * Two things are load-bearing, and both are needed:
 * - `setVerticalFieldOfView(0.1)` — the narrow lens (public API, clamped by MapLibre to 0.1–150°);
 * - `calculateTileZoom = (z) => z` on every source — MapLibre picks tile detail by distance, assuming perspective;
 *   with a narrow lens it thinks everything is far away, loads zoom 8–12 tiles and the street map goes blank.
 *   Without perspective every tile is as near as the centre, so all load at the centre's zoom.
 * The style's own 3D buildings go (they would draw Manyata's real buildings in our towers' places), and its flat
 * buildings — drawn only at zoom 13–14 in OpenFreeMap's Liberty — are kept at every zoom so the map outside the
 * park stays a normal flat street map close up (the owner's choice, option 1).
 */

/** OpenFreeMap's street style: free, no key, no usage limits; credit OpenFreeMap / OpenMapTiles / OpenStreetMap. */
export const OFM_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

/** The lens, in degrees: narrow enough that the map has no visible perspective. */
export const MAP_FOV = 0.1;

type TileZoomHook = (
  requestedCenterZoom: number,
  distanceToTile2D: number,
  distanceToTileZ: number,
  distanceToCenter3D: number,
  cameraVerticalFOV: number,
) => number;

/** The few map calls made here, so the setup can be tested without WebGL. A maplibregl.Map satisfies it. */
export type ParallelMapLike = {
  addSource(id: string, source: unknown): unknown;
  addLayer(layer: unknown): unknown;
  getLayer(id: string): unknown;
  removeLayer(id: string): unknown;
  setLayerZoomRange(id: string, minzoom: number, maxzoom: number): unknown;
  getStyle(): { sources?: Record<string, unknown> } | undefined;
  getSource(id: string): unknown;
  setVerticalFieldOfView(fov: number): unknown;
};

/**
 * The park outline in [lng, lat] and the lawn colour. Our SVG draws the park's lawn at 0.95 opacity, so without this
 * the map's own buildings, roads and labels would ghost through inside the park; the mask, the top map layer, hides
 * them (the owner's option 1: inside the park, only our model).
 */
export type ParkMask = { ring: [number, number][]; color: string };

/** Run once the style has loaded (`style.load`), before the first frame is synced. */
export function prepareParallelMap(map: ParallelMapLike, park?: ParkMask): void {
  if (map.getLayer('building-3d')) map.removeLayer('building-3d');
  if (map.getLayer('building')) map.setLayerZoomRange('building', 13, 24);
  for (const id of Object.keys(map.getStyle()?.sources ?? {})) {
    const source = map.getSource(id) as { calculateTileZoom?: TileZoomHook } | undefined;
    if (source) source.calculateTileZoom = (requestedCenterZoom) => requestedCenterZoom;
  }
  if (park && park.ring.length >= 3) {
    const ring = [...park.ring];
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
    map.addSource('office-park', {
      type: 'geojson',
      data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } },
    });
    map.addLayer({ id: 'office-park-mask', type: 'fill', source: 'office-park', paint: { 'fill-color': park.color, 'fill-opacity': 1 } });
  }
  map.setVerticalFieldOfView(MAP_FOV);
}
