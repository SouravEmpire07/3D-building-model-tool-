import type L from 'leaflet';
import type { Polygon } from '@/types/db';

/**
 * The ONE place v2 talks to Leaflet's coordinate space.
 *
 * Leaflet `CRS.Simple` with bounds `[[0, 0], [imageH, imageW]]` puts lat = 0 at
 * the image BOTTOM and lat = imageH at the TOP; lng is x from the left edge.
 * v2 stores every polygon as `[[x, y], ...]` in image pixels with the origin
 * TOP-LEFT and y increasing DOWNWARD (SVG / CSS / canvas convention).
 *
 * So the vertical axis flips exactly here, and nowhere else:
 *   on load  →  lat  = imageH - y_px
 *   on save  →  y_px = imageH - lat
 *
 * Nothing downstream of the editor (viewer, map, geo.ts) ever flips.
 */

/** Leaflet bounds for an image of the given size, in CRS.Simple. */
export function imageBounds(imageW: number, imageH: number): L.LatLngBoundsLiteral {
  return [[0, 0], [imageH, imageW]];
}

/** Stored pixel → Leaflet position. `lat = imageH - y`. */
export function pixelToLatLng(imageH: number, x: number, y: number): L.LatLngTuple {
  return [imageH - y, x];
}

/** Leaflet position → stored pixel. `y = imageH - lat`. Rounded to whole pixels. */
export function latLngToPixel(imageH: number, ll: L.LatLngLiteral): [number, number] {
  return [Math.round(ll.lng), Math.round(imageH - ll.lat)];
}

/** A stored polygon as Leaflet latlngs, ready for `L.polygon`. */
export function polygonToLatLngs(imageH: number, polygon: Polygon): L.LatLngTuple[] {
  return polygon.map(([x, y]) => pixelToLatLng(imageH, x, y));
}

/**
 * Leaflet latlngs as a stored polygon. Vertices are clamped to the image so a
 * handle dragged past the edge can never persist a point outside the plan.
 */
export function latLngsToPolygon(
  imageW: number,
  imageH: number,
  latlngs: L.LatLngLiteral[],
): Polygon {
  return latlngs.map((ll) => {
    const [x, y] = latLngToPixel(imageH, ll);
    return [clamp(x, 0, imageW), clamp(y, 0, imageH)];
  });
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
