'use client';

import dynamic from 'next/dynamic';

/**
 * Where the project is: a map you click, with the coordinates written out
 * beside it so a pin copied from somewhere else can be pasted in.
 *
 * maplibre-gl is a quarter of a megabyte and touches `window` at import time,
 * so it is loaded client-only. This wrapper is a Client Component precisely so
 * that `ssr: false` is legal here — the same call inside a Server Component is
 * a build error that tsc cannot see.
 */
const MapPinPicker = dynamic(() => import('./MapPinPicker'), {
  ssr: false,
  loading: () => (
    <div className="pj-well flex h-full w-full items-center justify-center rounded-lg">
      <span className="pj-micro">Loading the map…</span>
    </div>
  ),
});

export interface LocationFieldProps {
  lat: string;
  lng: string;
  onChange: (lat: string, lng: string) => void;
  maptilerKey: string;
  /** Tailwind height for the map box. */
  height?: string;
}

/** Blank, half-typed and out-of-range values all mean "no pin yet". */
function coord(v: string, max: number): number | null {
  const n = Number(v);
  if (v.trim() === '' || !Number.isFinite(n) || Math.abs(n) > max) return null;
  return n;
}

export default function LocationField({
  lat, lng, onChange, maptilerKey, height = 'h-[280px] sm:h-[340px]',
}: LocationFieldProps) {
  const latN = coord(lat, 90);
  const lngN = coord(lng, 180);
  const pinned = latN != null && lngN != null;

  if (!maptilerKey) {
    return (
      <div className="flex flex-col gap-3">
        <p className="pj-meta">
          The map needs <span className="pj-num">NEXT_PUBLIC_MAPTILER_KEY</span>. Type the
          coordinates instead.
        </p>
        <Coords lat={lat} lng={lng} onChange={onChange} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className={height}>
        <MapPinPicker
          latitude={latN}
          longitude={lngN}
          maptilerKey={maptilerKey}
          onPick={(a, b) => onChange(String(a), String(b))}
          className="h-full w-full"
        />
      </div>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <Coords lat={lat} lng={lng} onChange={onChange} />
        {!pinned && (
          <p className="pj-hint pb-1.5">Click the map to place the pin.</p>
        )}
      </div>
    </div>
  );
}

function Coords({
  lat, lng, onChange,
}: {
  lat: string; lng: string; onChange: (lat: string, lng: string) => void;
}) {
  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="pj-label">Latitude</span>
        <input
          className="pj-field pj-num w-[132px]"
          inputMode="decimal"
          value={lat}
          placeholder="12.969800"
          onChange={(e) => onChange(e.target.value, lng)}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="pj-label">Longitude</span>
        <input
          className="pj-field pj-num w-[132px]"
          inputMode="decimal"
          value={lng}
          placeholder="77.750000"
          onChange={(e) => onChange(lat, e.target.value)}
        />
      </label>
    </>
  );
}
