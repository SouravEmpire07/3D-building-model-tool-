'use client';

import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

/**
 * Click the ground to say where the project is.
 *
 * v1 had this and v2 regressed to two decimal boxes, which is the wrong tool:
 * nobody knows their site's latitude, everybody knows the junction it is off.
 * The typed coordinates stay — for the case where someone is pasting a pin out
 * of Google Maps — but the map is the primary control and they are the echo.
 *
 * Two basemaps, because they answer different questions: streets tells you the
 * road you are on, satellite tells you which field is yours.
 */

const STYLES = {
  streets: 'https://api.maptiler.com/maps/streets-v2/style.json?key=',
  satellite: 'https://api.maptiler.com/maps/hybrid/style.json?key=',
} as const;

type StyleKey = keyof typeof STYLES;

/** Centre of India — where a picker with no pin yet has to start. */
const INDIA: [number, number] = [78.9629, 20.5937];

export interface MapPinPickerProps {
  latitude: number | null;
  longitude: number | null;
  onPick: (lat: number, lng: number) => void;
  /** NEXT_PUBLIC_MAPTILER_KEY. */
  maptilerKey: string;
  className?: string;
}

export default function MapPinPicker({
  latitude, longitude, onPick, maptilerKey, className,
}: MapPinPickerProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);

  /**
   * True while the last coordinate change came from a click on this very map.
   * Without it the sync effect below flies the camera to a point it is already
   * centred on, and the map lurches under the hand that just clicked it.
   */
  const fromMapRef = useRef(false);

  /**
   * The style actually applied to the map. Compared rather than using a
   * "skip the first run" flag, so React Strict Mode's double invoke cannot
   * fire setStyle on a still-loading map and blank it.
   */
  const appliedRef = useRef<StyleKey>('streets');
  const [style, setStyle] = useState<StyleKey>('streets');

  // The click handler is re-created on every render; the map keeps the first
  // one forever, so it has to read the current callback through a ref.
  const onPickRef = useRef(onPick);
  useEffect(() => { onPickRef.current = onPick; });

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;

    const hasPin = latitude != null && longitude != null;

    const map = new maplibregl.Map({
      container: box,
      style: STYLES.streets + maptilerKey,
      center: hasPin ? [longitude, latitude] : INDIA,
      zoom: hasPin ? 15 : 3.6,
      // Past ~18 the free imagery has no more native resolution and further
      // zoom only upscales the last tile into blur.
      maxZoom: 18,
      dragRotate: false,
      attributionControl: { compact: true },
      /**
       * The picker sits inside a form that scrolls. Without this, a wheel over
       * the map either zooms it when the reader meant to scroll the page, or
       * scrolls the page when they meant to zoom — and on a phone, one finger
       * on the map traps the page entirely. Cooperative gestures resolve both:
       * ctrl+wheel zooms, two fingers pan, and a plain scroll always belongs to
       * the page.
       */
      cooperativeGestures: true,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    // pseudo:true is a CSS expand to fill the window, not the OS fullscreen
    // takeover — and it maximises the WRAPPER so the basemap toggle comes too.
    map.addControl(
      new maplibregl.FullscreenControl({ container: wrapRef.current ?? undefined, pseudo: true }),
      'top-right',
    );

    mapRef.current = map;

    if (hasPin) {
      markerRef.current = new maplibregl.Marker({ color: '#242424' })
        .setLngLat([longitude, latitude])
        .addTo(map);
    }

    map.on('click', (e) => {
      const { lat, lng } = e.lngLat;
      if (markerRef.current) markerRef.current.setLngLat([lng, lat]);
      else markerRef.current = new maplibregl.Marker({ color: '#242424' }).setLngLat([lng, lat]).addTo(map);
      fromMapRef.current = true;
      onPickRef.current(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
    });

    map.getCanvas().style.cursor = 'crosshair';

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Built once. Later coordinate changes are handled by the sync effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maptilerKey]);

  // setStyle swaps only the basemap: the marker, the controls and the click
  // handler all live on the map instance, and the camera is kept.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || appliedRef.current === style) return;
    appliedRef.current = style;
    map.setStyle(STYLES[style] + maptilerKey);
  }, [style, maptilerKey]);

  // Coordinates typed or pasted into the boxes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (fromMapRef.current) { fromMapRef.current = false; return; }
    if (latitude == null || longitude == null) return;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

    const at: [number, number] = [longitude, latitude];
    if (markerRef.current) markerRef.current.setLngLat(at);
    else markerRef.current = new maplibregl.Marker({ color: '#242424' }).setLngLat(at).addTo(map);
    map.flyTo({ center: at, zoom: Math.max(map.getZoom(), 15), duration: 600 });
  }, [latitude, longitude]);

  return (
    <div
      ref={wrapRef}
      className={`pj-map relative overflow-hidden rounded-lg border border-[color:var(--pj-line)] ${className ?? ''}`}
    >
      {/* h-full, never `absolute inset-0`: MapLibre forces position:relative on
          its container, which cancels inset-0's top/bottom and collapses the
          map to zero height. */}
      <div ref={boxRef} className="h-full w-full" style={{ touchAction: 'pan-y' }} />

      <div
        className="pj-seg absolute left-2.5 top-2.5 z-10 shadow-sm"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {(['streets', 'satellite'] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={style === key}
            onClick={(e) => { e.stopPropagation(); setStyle(key); }}
            className="pj-seg-item"
          >
            {key === 'streets' ? 'Streets' : 'Satellite'}
          </button>
        ))}
      </div>
    </div>
  );
}
