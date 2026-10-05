'use client';

import { useEffect, useRef } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MlMap, type Marker } from 'maplibre-gl';
import {
  LANDMARK_ROUTE_IDS, fetchRoute, formatKm, formatMinutes,
  type LatLng, type ReachPoint, type RouteLine,
} from '@/lib/map/landmark-routing';
import './landmark-pin.css';

interface Props {
  map: MlMap | null;
  origin: LatLng | null;
  /** Usually one — the landmark the buyer picked. Empty clears the map. */
  destinations: ReachPoint[];
  /** Fires once every route has resolved (driving or straight-line fallback). */
  onRoutes?: (routes: RouteLine[]) => void;
}

const IDS = LANDMARK_ROUTE_IDS;
const CASING_ID = `${IDS.line}-casing`;

/**
 * Draws the project→landmark route(s).
 *
 * EVERY route lives in ONE geojson source under these fixed layer ids — the
 * solid line, a dashed twin for straight-line fallbacks, and a white casing
 * beneath both for legibility over the basemap. Per-destination ids would break
 * anything inserted relative to the route (the site-plan raster group anchors
 * itself by layer id), so the ids are constants and the feature count varies.
 *
 * Renders no DOM of its own beyond the midpoint distance badges.
 */
export default function LandmarkRoute({ map, origin, destinations, onRoutes }: Props) {
  const onRoutesRef = useRef(onRoutes);
  onRoutesRef.current = onRoutes;
  const badges = useRef<Marker[]>([]);

  // Re-run on the endpoints, not on array identity.
  const destKey = destinations.map((d) => `${d.id}:${d.lng}:${d.lat}`).join('|');
  const originKey = origin ? `${origin.lng}:${origin.lat}` : '';

  useEffect(() => {
    if (!map) return;

    const clear = () => {
      badges.current.forEach((b) => { try { b.remove(); } catch { /* gone */ } });
      badges.current = [];
      try {
        for (const id of [IDS.dash, IDS.line, CASING_ID]) {
          if (map.getLayer(id)) map.removeLayer(id);
        }
        if (map.getSource(IDS.source)) map.removeSource(IDS.source);
      } catch {
        // The map was removed while we were tidying — nothing left to clean.
      }
    };

    if (!origin || destinations.length === 0) {
      clear();
      return;
    }

    let stale = false;
    const ctl = new AbortController();
    const from = origin;

    (async () => {
      const routes = await Promise.all(destinations.map((d) => fetchRoute(from, d, ctl.signal)));
      if (stale) return;

      try {
        const data: GeoJSON.FeatureCollection = {
          type: 'FeatureCollection',
          features: routes.map((r) => ({
            type: 'Feature',
            properties: { id: r.id, approx: r.approx },
            geometry: { type: 'LineString', coordinates: r.coords },
          })),
        };

        const source = map.getSource(IDS.source) as GeoJSONSource | undefined;
        if (source) {
          source.setData(data);
        } else {
          map.addSource(IDS.source, { type: 'geojson', data });
          map.addLayer({
            id: CASING_ID, type: 'line', source: IDS.source,
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.85 },
          });
          map.addLayer({
            id: IDS.line, type: 'line', source: IDS.source,
            filter: ['!=', ['get', 'approx'], true],
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': '#0f7b8a', 'line-width': 4, 'line-opacity': 0.95 },
          });
          // Dashed twin = straight-line fallbacks. Directly above the solid
          // layer so anything anchored to the route id stays below both.
          map.addLayer({
            id: IDS.dash, type: 'line', source: IDS.source,
            filter: ['==', ['get', 'approx'], true],
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
              'line-color': '#0f7b8a', 'line-width': 4, 'line-opacity': 0.95,
              'line-dasharray': [1.2, 1.6],
            },
          });
        }

        badges.current.forEach((b) => b.remove());
        badges.current = routes.map((r) => {
          const el = document.createElement('div');
          el.className = 'landmark-route-badge';
          const time = formatMinutes(r.minutes);
          el.textContent = `${r.approx ? '~' : ''}${formatKm(r.km)}${time ? ` · ${time}` : ''}`;
          return new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat(r.coords[Math.floor(r.coords.length / 2)])
            .addTo(map);
        });

        onRoutesRef.current?.(routes);
      } catch {
        // Map torn down mid-draw.
      }
    })();

    return () => {
      stale = true;
      ctl.abort();
      clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, originKey, destKey]);

  return null;
}
