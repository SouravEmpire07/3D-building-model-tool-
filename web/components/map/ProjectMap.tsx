'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Building, Floor, Project, Unit, UnitShape } from '@/types/db';
import { STATUS_COLOR, STATUS_LABEL } from '@/types/db';
import type { BuildingWithFloors } from '@/lib/queries';
import {
  buildingHeight, closeRing, floorToLngLat, footprintCentre, levelAltitude, siteToLngLat,
  type LngLat,
} from '@/lib/geo';
import { inr, sqft } from '@/lib/format';

const MASS = '#9aa3b1';

interface Props {
  project: Project;
  buildings: BuildingWithFloors[];
  units: Unit[];
  shapes: UnitShape[];
  maptilerKey: string;
}

type View =
  | { kind: 'map' }
  | { kind: 'site' }
  | { kind: 'building'; building: BuildingWithFloors }
  | { kind: 'floor'; building: BuildingWithFloors; floor: Floor; unit?: Unit };

export default function ProjectMap({ project, buildings, units, shapes, maptilerKey }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>({ kind: 'map' });
  const [tint, setTint] = useState(false);

  const georeferenced = Boolean(project.geo_bounds && project.site_plan_width && project.site_plan_height);

  const unitsByFloor = useMemo(() => {
    const m = new Map<string, Unit[]>();
    units.forEach((u) => {
      if (!u.floor_id) return;
      const list = m.get(u.floor_id) ?? [];
      list.push(u);
      m.set(u.floor_id, list);
    });
    return m;
  }, [units]);

  const unitById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const shapesByFloor = useMemo(() => {
    const m = new Map<string, { unit: Unit; polygon: UnitShape['polygon'] }[]>();
    shapes.forEach((s) => {
      if (!s.floor_id) return;
      const u = unitById.get(s.unit_id);
      if (!u) return;
      const list = m.get(s.floor_id) ?? [];
      list.push({ unit: u, polygon: s.polygon });
      m.set(s.floor_id, list);
    });
    return m;
  }, [shapes, unitById]);

  const unitsOfBuilding = useCallback(
    (b: Building) => units.filter((u) => u.building_id === b.id),
    [units],
  );

  const tintOf = useCallback((b: Building) => {
    const list = unitsOfBuilding(b);
    if (!list.length) return MASS;
    const ratio = list.filter((u) => u.status === 'available').length / list.length;
    if (ratio === 0) return STATUS_COLOR.sold;
    if (ratio < 0.34) return STATUS_COLOR.negotiation;
    return STATUS_COLOR.available;
  }, [unitsOfBuilding]);

  // ── sources ────────────────────────────────────────────────────────────
  const buildingsGeoJSON = useCallback(() => ({
    type: 'FeatureCollection' as const,
    features: buildings
      .filter((b) => b.footprint && b.footprint.length >= 3)
      .map((b) => ({
        type: 'Feature' as const,
        properties: {
          bid: b.id,
          name: b.name,
          height: buildingHeight(b, b.floors.length),
          colour: tint ? tintOf(b) : MASS,
          selected: view.kind !== 'map' && 'building' in view && view.building.id === b.id ? 1 : 0,
        },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [closeRing(b.footprint!.map((p) => siteToLngLat(project, p[0], p[1])) as LngLat[])],
        },
      })),
  }), [buildings, project, tint, tintOf, view]);

  const slabGeoJSON = useCallback(() => {
    if (view.kind !== 'floor') return { type: 'FeatureCollection' as const, features: [] };
    const { building, floor } = view;
    const base = levelAltitude(building, floor.level);
    const list = shapesByFloor.get(floor.id) ?? [];
    return {
      type: 'FeatureCollection' as const,
      features: list.map(({ unit, polygon }) => ({
        type: 'Feature' as const,
        properties: {
          uid: unit.id,
          colour: STATUS_COLOR[unit.status],
          base: base + 0.15,
          top: base + 1.0,
        },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [closeRing(
            polygon.map((p) => floorToLngLat(project, building, floor, p[0], p[1])) as LngLat[],
          )],
        },
      })),
    };
  }, [view, shapesByFloor, project]);

  // ── init ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!holder.current || mapRef.current || !georeferenced) return;
    if (project.latitude == null || project.longitude == null) return;

    const map = new maplibregl.Map({
      container: holder.current,
      style: {
        version: 8,
        sources: {
          base: {
            type: 'raster',
            tiles: [`https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${maptilerKey}`],
            tileSize: 256,
            attribution: '&copy; MapTiler &copy; OpenStreetMap contributors',
          },
        },
        layers: [{ id: 'base', type: 'raster', source: 'base' }],
      },
      center: [project.longitude, project.latitude],
      zoom: 15.1,
      pitch: 0,
      bearing: -18,
      attributionControl: { compact: true },
    });
    mapRef.current = map;

    map.on('load', () => {
      map.addSource('bld', { type: 'geojson', data: buildingsGeoJSON() });
      map.addSource('slab', { type: 'geojson', data: slabGeoJSON() });

      // Towers fade in as you approach, so the map never pops.
      map.addLayer({
        id: 'bld-3d', type: 'fill-extrusion', source: 'bld',
        paint: {
          'fill-extrusion-color': ['get', 'colour'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-base': 0,
          'fill-extrusion-vertical-gradient': true,
          'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 15.0, 0, 16.6, 0.92],
        },
      });
      map.addLayer({
        id: 'bld-outline', type: 'line', source: 'bld',
        paint: {
          'line-color': '#5b6675',
          'line-width': ['case', ['==', ['get', 'selected'], 1], 2.2, 0.7],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.0, 0, 16.6, 0.75],
        },
      });
      map.addLayer({
        id: 'slab-3d', type: 'fill-extrusion', source: 'slab',
        paint: {
          'fill-extrusion-color': ['get', 'colour'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-opacity': 0.95,
        },
      });

      map.on('click', 'bld-3d', (e) => {
        const bid = e.features?.[0]?.properties?.bid as string | undefined;
        const b = buildings.find((x) => x.id === bid);
        if (b) enterBuilding(b);
      });
      map.on('click', 'slab-3d', (e) => {
        const uid = e.features?.[0]?.properties?.uid as string | undefined;
        const u = uid ? unitById.get(uid) : undefined;
        if (u) setView((v) => (v.kind === 'floor' ? { ...v, unit: u } : v));
      });
      for (const id of ['bld-3d', 'slab-3d']) {
        map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
      }

      setReady(true);
    });

    return () => { map.remove(); mapRef.current = null; };
    // Intentionally mount-once: handlers read the latest state via refs/setState.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [georeferenced]);

  // ── keep sources in step with state ────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource('bld') as maplibregl.GeoJSONSource | undefined)?.setData(buildingsGeoJSON());
    (map.getSource('slab') as maplibregl.GeoJSONSource | undefined)?.setData(slabGeoJSON());

    // Entering a tower REMOVES its shell rather than fading it: a translucent
    // fill-extrusion still writes depth, so a see-through tower would silently
    // occlude the floor slab inside it. The outline stays for context.
    if (view.kind === 'floor') {
      map.setFilter('bld-3d', ['!=', ['get', 'bid'], view.building.id]);
    } else {
      map.setFilter('bld-3d', null);
    }
  }, [view, tint, ready, buildingsGeoJSON, slabGeoJSON]);

  // ── navigation ─────────────────────────────────────────────────────────
  const flyToSite = useCallback(() => {
    const map = mapRef.current;
    setView({ kind: 'site' });
    if (map && project.latitude != null && project.longitude != null) {
      map.flyTo({
        center: [project.longitude, project.latitude],
        zoom: 17.1, pitch: 58, bearing: -18, duration: 2400,
      });
    }
  }, [project]);

  const enterBuilding = useCallback((b: BuildingWithFloors) => {
    const map = mapRef.current;
    setView({ kind: 'building', building: b });
    const centre = footprintCentre(project, b);
    if (map && centre) map.flyTo({ center: centre, zoom: 17.9, pitch: 62, duration: 1400 });
  }, [project]);

  const enterFloor = useCallback((b: BuildingWithFloors, f: Floor) => {
    const map = mapRef.current;
    setView({ kind: 'floor', building: b, floor: f });
    if (map) map.flyTo({ zoom: 18.4, pitch: 56, duration: 1000 });
  }, []);

  const backToMap = useCallback(() => {
    const map = mapRef.current;
    setView({ kind: 'map' });
    if (map && project.latitude != null && project.longitude != null) {
      map.flyTo({
        center: [project.longitude, project.latitude],
        zoom: 15.1, pitch: 0, duration: 1600,
      });
    }
  }, [project]);

  // ── project pin ────────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || project.latitude == null || project.longitude == null) return;
    const el = document.createElement('div');
    el.className = 'cursor-pointer';
    const avail = units.filter((u) => u.status === 'available').length;
    el.innerHTML =
      `<div class="panel flex items-center gap-2 whitespace-nowrap rounded-full py-[7px] pl-2 pr-3 text-[12.5px] font-semibold">
         <span class="block h-[9px] w-[9px] rounded-full" style="background:${STATUS_COLOR.available}"></span>
         ${project.name}
         <span class="font-normal text-[11.5px] text-[color:var(--color-muted)]">${avail} available</span>
       </div>`;
    el.addEventListener('click', flyToSite);
    const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat([project.longitude, project.latitude])
      .addTo(map);
    return () => { marker.remove(); };
  }, [ready, project, units, flyToSite]);

  if (!georeferenced) {
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div className="panel max-w-md p-6">
          <p className="text-[15px] font-semibold">{project.name} isn&rsquo;t on the map yet</p>
          <p className="mt-2 text-[13.5px] text-[color:var(--color-muted)]">
            Set the project&rsquo;s location and site dimensions in the admin, then pin it to the
            map. Until then the plan viewer still works.
          </p>
        </div>
      </div>
    );
  }

  const selectedBuilding = view.kind === 'building' || view.kind === 'floor' ? view.building : null;
  const selectedFloor = view.kind === 'floor' ? view.floor : null;
  const selectedUnit = view.kind === 'floor' ? view.unit : undefined;
  const totals = { available: units.filter((u) => u.status === 'available').length, total: units.length };
  const sellable = buildings.filter((b) => b.is_sellable);
  const cheapest = units.length ? Math.min(...units.map((u) => Number(u.total_price) || 0)) : 0;

  return (
    <div className="relative h-full w-full">
      {/*
        Fills the parent by HEIGHT, not by absolute inset. MapLibre adds its own
        `.maplibregl-map { position: relative }` to this node, which has the same
        specificity as Tailwind's `absolute` and lands later in the cascade — so
        `absolute inset-0` silently loses, the element gets no height, and the
        map renders blank. Same trap as the marker classes noted in CLAUDE.md.
      */}
      <div ref={holder} className="h-full w-full" />

      {/* breadcrumb */}
      <nav className="panel absolute left-3.5 top-3.5 flex items-center gap-0.5 px-2.5 py-2 text-[12.5px]">
        <Crumb label="Map" onClick={backToMap} current={view.kind === 'map'} />
        <Sep />
        <Crumb label={project.name} onClick={flyToSite} current={view.kind === 'site'} />
        {selectedBuilding && (
          <>
            <Sep />
            <Crumb
              label={selectedBuilding.kind === 'tower' ? `Tower ${selectedBuilding.name}` : selectedBuilding.name}
              onClick={() => enterBuilding(selectedBuilding)}
              current={view.kind === 'building'}
            />
          </>
        )}
        {selectedFloor && (
          <>
            <Sep />
            <Crumb
              label={`Floor ${selectedFloor.label}`}
              onClick={() => enterFloor(selectedBuilding!, selectedFloor)}
              current={view.kind === 'floor' && !selectedUnit}
            />
          </>
        )}
        {selectedUnit && (
          <>
            <Sep />
            <Crumb label={selectedUnit.identifier} current />
          </>
        )}
      </nav>

      {/* project card */}
      <aside className="panel absolute right-3.5 top-3.5 w-[246px] p-3.5">
        <h1 className="text-[17px] font-semibold tracking-tight">{project.name}</h1>
        {project.description && (
          <p className="mt-0.5 text-[12px] text-[color:var(--color-muted)]">{project.description}</p>
        )}
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-[color:var(--color-line-soft)] pt-2.5 text-[12px]">
          <Row k={sellable.length === 1 ? 'Building' : 'Buildings'} v={String(sellable.length)} />
          <Row k="Homes" v={String(totals.total)} />
          <Row k="Available" v={String(totals.available)} />
          {cheapest > 0 && <Row k="From" v={inr(cheapest)} />}
        </dl>
        {project.rera_number && (
          <p className="mono mt-2.5 break-all text-[9.5px] leading-snug text-[color:var(--color-muted)]">
            RERA {project.rera_number}
          </p>
        )}
      </aside>

      {/* floor selector */}
      {selectedBuilding && selectedBuilding.floors.length > 1 && (
        <aside
          /* Left rail, under the breadcrumb. It used to sit on the right and
             collided with the project card, whose height varies with the
             description. Anchored top AND bottom so its height is derived
             rather than guessed at. */
          className="panel absolute left-3.5 flex flex-col gap-1.5 p-2.5"
          style={{ top: 62, bottom: 132 }}
        >
          <div className="hd text-center">Floor</div>
          <div className="flex flex-col-reverse gap-0.5 overflow-y-auto pr-0.5">
            {selectedBuilding.floors.map((f) => {
              const list = unitsByFloor.get(f.id) ?? [];
              const counts: Partial<Record<Unit['status'], number>> = {};
              list.forEach((u) => { counts[u.status] = (counts[u.status] ?? 0) + 1; });
              const isCurrent = selectedFloor?.id === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => enterFloor(selectedBuilding, f)}
                  aria-current={isCurrent}
                  title={list.length ? `${list.filter((u) => u.status === 'available').length} of ${list.length} available` : f.kind}
                  className={`mono grid grid-cols-[26px_46px] items-center gap-[7px] rounded-[5px] px-1.5 py-[3px] text-right text-[11px] font-medium ${
                    isCurrent
                      ? 'bg-[color:var(--color-accent-bg)] text-[color:var(--color-accent)] font-semibold'
                      : 'text-[color:var(--color-muted)] hover:bg-[color:var(--color-paper-2)] hover:text-[color:var(--color-ink)]'
                  }`}
                >
                  <span>{f.label}</span>
                  <span className="flex h-[5px] overflow-hidden rounded-sm bg-[color:var(--color-line)]">
                    {(['available', 'negotiation', 'booked', 'sold', 'blocked'] as const).map((s) =>
                      counts[s] ? (
                        <i key={s} className="block h-full"
                           style={{ width: `${(counts[s]! / list.length) * 100}%`, background: STATUS_COLOR[s] }} />
                      ) : null,
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* unit card */}
      {selectedUnit && selectedBuilding && selectedFloor && (
        <aside className="panel absolute bottom-3.5 right-3.5 w-[242px] p-3.5">
          <div className="mono text-[15px] font-semibold">{selectedUnit.identifier}</div>
          <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold"
               style={{ color: STATUS_COLOR[selectedUnit.status] }}>
            <i className="block h-[7px] w-[7px] rounded-full" style={{ background: STATUS_COLOR[selectedUnit.status] }} />
            {STATUS_LABEL[selectedUnit.status]}
          </div>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-[color:var(--color-line-soft)] pt-2.5 text-[12px]">
            <Row k="Type" v={selectedUnit.type_label ?? (selectedUnit.bedrooms ? `${selectedUnit.bedrooms} BHK` : '—')} />
            <Row k="Super built-up" v={sqft(selectedUnit.area_sqft)} />
            {selectedUnit.carpet_area_sqft && <Row k="Carpet" v={sqft(selectedUnit.carpet_area_sqft)} />}
            <Row k="Facing" v={selectedUnit.facing ?? '—'} />
            <Row k="Floor" v={`${selectedFloor.label} of ${selectedBuilding.floors.length}`} />
            <Row k="All-in" v={inr(selectedUnit.total_price)} />
          </dl>
          {shapes.filter((s) => s.unit_id === selectedUnit.id).length > 1 && (
            <p className="mt-2 text-[11px] font-semibold text-[color:var(--color-accent)]">
              Duplex — spans two floors
            </p>
          )}
          <Link
            href={`/${project.slug}/${encodeURIComponent(selectedUnit.identifier)}`}
            className="btn mt-3 w-full"
          >
            View details
          </Link>
        </aside>
      )}

      {/* controls */}
      <div className="panel absolute bottom-3.5 left-3.5 flex max-w-[250px] flex-col gap-2.5 p-3">
        <div>
          <div className="hd mb-1.5">Display</div>
          <button
            type="button"
            onClick={() => setTint((t) => !t)}
            aria-pressed={tint}
            className={`mono rounded-md border px-2.5 py-[5px] text-[11.5px] font-medium ${
              tint
                ? 'border-[color:var(--color-accent)] bg-[color:var(--color-accent-bg)] text-[color:var(--color-accent)] font-semibold'
                : 'border-transparent bg-[color:var(--color-paper-2)] text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]'
            }`}
          >
            Tint by availability
          </button>
        </div>
        <p className="text-[11.5px] leading-relaxed text-[color:var(--color-muted)]">
          {selectedBuilding
            ? 'Pick a floor on the left. Its units render as a slab at the true altitude — click one.'
            : 'Click the pin to fly in, then click a building. Drag to orbit, right-drag to tilt.'}
        </p>
      </div>

      {/* legend */}
      {selectedBuilding && (
        <div className="panel absolute bottom-3.5 left-1/2 hidden -translate-x-1/2 gap-3 whitespace-nowrap px-3 py-2 text-[11px] text-[color:var(--color-muted)] xl:flex">
          {(['available', 'negotiation', 'booked', 'sold', 'blocked'] as const).map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <i className="block h-[7px] w-[7px] rounded-full" style={{ background: STATUS_COLOR[s] }} />
              {STATUS_LABEL[s]}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Crumb({ label, onClick, current }: { label: string; onClick?: () => void; current?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-current={current}
      className={`whitespace-nowrap rounded-md px-[7px] py-1 font-medium ${
        current ? 'text-[color:var(--color-ink)] font-semibold' : 'text-[color:var(--color-muted)]'
      } ${onClick ? 'cursor-pointer hover:bg-[color:var(--color-paper-2)] hover:text-[color:var(--color-ink)]' : 'cursor-default'}`}
    >
      {label}
    </button>
  );
}

function Sep() {
  return <span className="text-[11px] text-[color:var(--color-line)]">/</span>;
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="text-[color:var(--color-muted)]">{k}</dt>
      <dd className="mono m-0 text-right font-medium">{v}</dd>
    </>
  );
}
