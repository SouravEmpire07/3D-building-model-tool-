import { MercatorCoordinate, type Map as MlMap } from 'maplibre-gl';
import type { LngLat } from '@/lib/geo';

/**
 * Everything about putting a floor at its REAL height on the geo map.
 *
 * MapLibre has no altitude in its public surface: a raster source is draped on
 * the ground, a Marker takes a lng/lat and nothing else, and `map.project()`
 * answers for the ground plane only. The one thing that DOES understand height
 * is `fill-extrusion` — and, since this feature, our own custom WebGL layer.
 * This module is the arithmetic those two need, and the arithmetic every other
 * ground-only API needs to be told where an elevated thing really lands.
 *
 * Three facts it rests on, all of them checked against maplibre-gl 5.24 source:
 *
 *  1. Mercator space is ISOTROPIC in the renderer: x, y and z are the same
 *     units, and `MercatorCoordinate.fromLngLat(ll, metres).z` is that unit.
 *  2. The camera sits `0.5 / tan(fov/2) * viewportHeight` PIXELS from the point
 *     the map is centred on. MapLibre's default fov (0.6435 rad) makes that
 *     exactly 1.5 viewport heights, and this app never calls `setFov`.
 *  3. Nothing here sets `padding` on the transform (fitBounds deliberately
 *     drops it before easing), so the map's centre point is the container's
 *     centre and the camera can be reconstructed from the public getters alone.
 */

/** MapLibre's default field of view puts the camera 1.5 viewport heights out. */
const CAMERA_HEIGHTS = 1.5;
const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
const METRES_PER_DEGREE_LAT = 110_574;

/**
 * The vertical stack of one floor, in metres above that floor's own slab.
 *
 * These separations are what stop the four coplanar-ish surfaces z-fighting,
 * and they are deliberately TIGHT. Under perspective, two surfaces `d` metres
 * apart are misregistered on screen by `d * tan(pitch)` metres — so every
 * centimetre of clearance is a centimetre the unit plates slide off the plan
 * drawing they are supposed to be registered with. At the framing this view
 * uses (~0.05 m per screen pixel) the 5 cm between the plan and the plates
 * costs about 1.4 px at a 52° tilt, which is invisible; a comfortable-looking
 * 0.5 m would cost 14 px, which is not.
 *
 * Tight is affordable because the depth buffer is far more precise than it
 * feels: at ~230 m from the camera with MapLibre's near plane at a few metres,
 * a 24-bit depth buffer resolves about a millimetre. 5 cm is fifty times that.
 */
export const FLOOR_STACK = {
  /** The cut-plane collar around the stump — a rim, so it reads as an edge. */
  bandBottom: -0.3,
  bandTop: 0.02,
  /** The plan drawing itself. */
  plan: 0.05,
  /** The unit plates: a low ledge, so the drawing shows through them. */
  plateBase: 0.1,
  plateTop: 0.45,
  /** Added to the plate top when a unit is hovered / selected. */
  plateHoverLift: 0.25,
  plateSelectedLift: 0.85,
} as const;

/** The tilt a floor is framed at. Flat enough to read the plan, steep enough to see it is up there. */
export const FLOOR_PITCH = 52;

export function metresPerPixel(latitude: number, zoom: number): number {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom);
}

interface CameraPoint { x: number; y: number; z: number }

/**
 * Where the camera is, in mercator units, from public getters only.
 *
 * The camera looks along the bearing and down at the pitch, from a point pulled
 * back off the centre. Screen-up in mercator is `(sin b, -cos b)` — mercator y
 * grows southward — so the camera is displaced the other way by `D·sin(pitch)`
 * and lifted by `D·cos(pitch)`.
 */
export function cameraMercator(map: MlMap): CameraPoint {
  const centre = map.getCenter();
  const worldSize = 512 * 2 ** map.getZoom();
  const height = map.getCanvas().clientHeight || 1;
  const distance = (CAMERA_HEIGHTS * height) / worldSize;
  const pitch = (map.getPitch() * Math.PI) / 180;
  const bearing = (map.getBearing() * Math.PI) / 180;
  const upX = Math.sin(bearing);
  const upY = -Math.cos(bearing);
  const c = MercatorCoordinate.fromLngLat(centre, 0);
  return {
    x: c.x - upX * distance * Math.sin(pitch),
    y: c.y - upY * distance * Math.sin(pitch),
    z: distance * Math.cos(pitch),
  };
}

/**
 * The ground lng/lat that projects to the SAME screen pixel as `at` would if it
 * were `altitude` metres up — the point's shadow along the camera ray.
 *
 * This is how a ground-only API (a Marker, `map.project`) is made to place
 * something at height. It is exact, not an approximation: the renderer treats
 * mercator x/y/z as one Euclidean space, so the ray really is a straight line
 * in these coordinates.
 *
 * Returns null when the camera is at or below the plane — there is no shadow to
 * put on the ground, and the caller should hide whatever it was placing.
 */
export function groundAnchorFor(map: MlMap, at: LngLat, altitude: number): LngLat | null {
  if (altitude <= 0) return at;
  const cam = cameraMercator(map);
  const p = MercatorCoordinate.fromLngLat(at, altitude);
  if (cam.z <= p.z * 1.05) return null;
  const t = cam.z / (cam.z - p.z);
  const g = new MercatorCoordinate(cam.x + (p.x - cam.x) * t, cam.y + (p.y - cam.y) * t, 0);
  const ll = g.toLngLat();
  return [ll.lng, ll.lat];
}

/**
 * Turn a camera that frames a footprint ON THE GROUND into one that frames the
 * same footprint `altitude` metres up, at the same apparent size and position.
 *
 * `cameraForBounds` answers for the ground plane, which is the wrong plane once
 * the plan is lifted: an object at height is both nearer the camera (so bigger)
 * and off-axis (so it climbs the screen — for a 30-storey floor, off the top of
 * a phone). Both corrections are exact, and both fall out of one requirement —
 * that the lifted point sit on the camera's own axis at the distance the ground
 * point used to be:
 *
 *   distance    D = D₀ + h / cos(pitch)   ⇒  zoom = z₀ − log₂(D / D₀)
 *   centre      moved UP-SCREEN by h · tan(pitch)
 *
 * Bearing is always 0 in floor view (a plan you have to mentally un-rotate
 * answers nothing about facing), so up-screen is due north and the shift is a
 * pure latitude offset.
 */
export function liftedCamera(
  map: MlMap,
  centre: LngLat,
  groundZoom: number,
  altitude: number,
  pitch: number,
): { center: LngLat; zoom: number } {
  if (altitude <= 0.5) return { center: centre, zoom: groundZoom };
  const height = map.getCanvas().clientHeight || 1;
  const pitchRad = (pitch * Math.PI) / 180;
  const d0 = CAMERA_HEIGHTS * height * metresPerPixel(centre[1], groundZoom);
  const alongAxis = altitude / Math.cos(pitchRad);
  const zoom = Math.max(map.getMinZoom(), groundZoom - Math.log2(1 + alongAxis / d0));
  const lat = centre[1] + (altitude * Math.tan(pitchRad)) / METRES_PER_DEGREE_LAT;
  return { center: [centre[0], lat], zoom };
}
