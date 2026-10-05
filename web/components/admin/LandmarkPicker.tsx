'use client';

import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MlMap, type Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

export interface PickerPin {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  /** Drawn hollow: it is the point being placed, not a saved landmark. */
  draft?: boolean;
}

interface Props {
  maptilerKey: string;
  centre: [number, number];
  pins: PickerPin[];
  selectedId: string | null;
  onPick: (lat: number, lng: number) => void;
  onSelect: (id: string) => void;
}

/**
 * Click-to-place map for landmarks. Deliberately dumb: it renders the pins it
 * is given and reports clicks. All state lives in LandmarkManager so the list
 * and the map can never disagree about what is selected.
 */
export default function LandmarkPicker({
  maptilerKey, centre, pins, selectedId, onPick, onSelect,
}: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);

  // Handlers change on every render; the map is built once, so read them
  // through a ref instead of tearing the map down.
  const pick = useRef(onPick);
  const select = useRef(onSelect);
  pick.current = onPick;
  select.current = onSelect;

  useEffect(() => {
    if (!holder.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: holder.current,
      style: `https://api.maptiler.com/maps/streets-v2/style.json?key=${maptilerKey}`,
      center: centre,
      zoom: 12,
      attributionControl: false,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('click', (e) => pick.current(e.lngLat.lat, e.lngLat.lng));
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // centre is the initial camera only — re-centring on every keystroke would
    // fight the user's own panning.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maptilerKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markers.current.forEach((m) => m.remove());
    markers.current = pins.map((p) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.title = p.name;
      const on = p.id === selectedId;
      el.style.cssText = [
        'width:15px', 'height:15px', 'border-radius:50%', 'cursor:pointer', 'padding:0',
        `background:${p.draft ? '#fff' : on ? 'var(--color-accent, #b0492c)' : '#141a22'}`,
        `border:2.5px solid ${p.draft ? 'var(--color-accent, #b0492c)' : '#fff'}`,
        'box-shadow:0 1px 4px rgba(0,0,0,.35)',
      ].join(';');
      // Never transform the marker root — maplibre owns its transform and any
      // change here shifts the geo-anchor.
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!p.draft) select.current(p.id);
      });
      return new maplibregl.Marker({ element: el })
        .setLngLat([p.longitude, p.latitude])
        .addTo(map);
    });
  }, [pins, selectedId]);

  // Sized by height, never `absolute inset-0`: maplibre injects its own
  // `.maplibregl-map { position: relative }` later in the cascade, so an
  // absolute container silently collapses to zero height.
  return <div ref={holder} className="h-full w-full" />;
}
