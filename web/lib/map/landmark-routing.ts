/**
 * Driving distance/time between a project and its company's landmarks.
 *
 * Backed by the public OSRM demo server. It is a courtesy service with no SLA,
 * so EVERY call degrades to a straight-line (haversine) answer that is labelled
 * `approx` rather than throwing: a dead router must leave the buyer with an
 * honest "~2.4 km as the crow flies", never a blank map or an error toast.
 *
 * Two calls, deliberately:
 *  - `fetchReach()` — ONE `/table` request for the whole list, so twenty
 *    landmarks cost one round trip instead of twenty. Gives km + minutes but no
 *    geometry, which is all the list needs.
 *  - `fetchRoute()` — ONE `/route` request for the landmark the buyer picked,
 *    which is the only one whose line is drawn.
 *
 * PRODUCTION NOTE: `router.project-osrm.org` must be in the CSP `connect-src`
 * once security headers are added to next.config.ts, or this dies silently.
 */

const OSRM = 'https://router.project-osrm.org';
/** The demo server rejects very long coordinate lists; the rest fall back to haversine. */
const TABLE_BATCH = 90;
const TIMEOUT_MS = 8000;

export interface LatLng { lat: number; lng: number }

export interface ReachPoint extends LatLng { id: string }

export interface Reach {
  km: number;
  /** Driving minutes, or null when only a straight-line distance is known. */
  minutes: number | null;
  /** true = straight-line fallback, not a driving figure. */
  approx: boolean;
}

export interface RouteLine extends Reach {
  id: string;
  coords: [number, number][];
}

/**
 * All landmark routes live in ONE source under these exact ids. Per-destination
 * layer ids would break any layer inserted relative to the route line (the site
 * plan raster group is anchored by id), so the ids are constants, not templates.
 */
export const LANDMARK_ROUTE_IDS = {
  source: 'landmark-route',
  line: 'landmark-route-line',
  dash: 'landmark-route-line-dash',
} as const;

const R_EARTH_KM = 6371;

export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function formatKm(km: number): string {
  if (!Number.isFinite(km)) return '—';
  if (km < 1) return `${Math.round(km * 100) * 10} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

export function formatMinutes(minutes: number | null): string | null {
  if (minutes == null || !Number.isFinite(minutes)) return null;
  const m = Math.max(1, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

/** Aborts on the caller's signal OR after TIMEOUT_MS, whichever comes first. */
async function getJson(url: string, signal?: AbortSignal): Promise<unknown | null> {
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

const coord = (p: LatLng) => `${p.lng},${p.lat}`;

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Driving km + minutes from `origin` to every point, keyed by point id.
 * Never rejects; unreachable entries come back as straight-line `approx`.
 */
export async function fetchReach(
  origin: LatLng,
  points: ReachPoint[],
  signal?: AbortSignal,
): Promise<Map<string, Reach>> {
  const out = new Map<string, Reach>();
  const straight = (p: ReachPoint): Reach =>
    ({ km: haversineKm(origin, p), minutes: null, approx: true });

  for (let i = 0; i < points.length; i += TABLE_BATCH) {
    const batch = points.slice(i, i + TABLE_BATCH);
    const path = [origin, ...batch].map(coord).join(';');
    const json = (await getJson(
      `${OSRM}/table/v1/driving/${path}?sources=0&annotations=duration,distance`,
      signal,
    )) as { durations?: unknown[][]; distances?: unknown[][] } | null;

    const durations =
      json && Array.isArray(json.durations) && Array.isArray(json.durations[0])
        ? json.durations[0] : null;
    const distances =
      json && Array.isArray(json.distances) && Array.isArray(json.distances[0])
        ? json.distances[0] : null;

    batch.forEach((p, idx) => {
      // Index 0 of the row is the origin→origin cell; destinations start at 1.
      const seconds = durations ? num(durations[idx + 1]) : null;
      const metres = distances ? num(distances[idx + 1]) : null;
      if (seconds == null && metres == null) {
        out.set(p.id, straight(p));
        return;
      }
      out.set(p.id, {
        km: metres != null ? metres / 1000 : haversineKm(origin, p),
        minutes: seconds != null ? seconds / 60 : null,
        approx: false,
      });
    });
  }

  return out;
}

/**
 * The drawn route. Falls back to a two-point straight line so the map always
 * shows WHERE the landmark is relative to the site.
 */
export async function fetchRoute(
  origin: LatLng,
  dest: ReachPoint,
  signal?: AbortSignal,
): Promise<RouteLine> {
  const json = (await getJson(
    `${OSRM}/route/v1/driving/${coord(origin)};${coord(dest)}?geometries=geojson&overview=full`,
    signal,
  )) as {
    routes?: { distance?: unknown; duration?: unknown; geometry?: { type?: string; coordinates?: unknown } }[];
  } | null;

  const route = json && Array.isArray(json.routes) ? json.routes[0] : undefined;
  const geometry = route?.geometry;
  const coords =
    geometry && Array.isArray(geometry.coordinates)
      ? (geometry.coordinates as [number, number][]) : null;

  if (geometry?.type === 'LineString' && coords && coords.length >= 2) {
    const metres = num(route?.distance);
    const seconds = num(route?.duration);
    return {
      id: dest.id,
      coords,
      km: metres != null ? metres / 1000 : haversineKm(origin, dest),
      minutes: seconds != null ? seconds / 60 : null,
      approx: false,
    };
  }

  return {
    id: dest.id,
    coords: [[origin.lng, origin.lat], [dest.lng, dest.lat]],
    km: haversineKm(origin, dest),
    minutes: null,
    approx: true,
  };
}
