'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import type { BuildingWithFloors } from '@/lib/queries';
import type { Floor, Project, Unit, UnitShape } from '@/types/db';

// Leaflet touches `window` at import time, so the editor is client-only.
const PolygonEditor = dynamic(() => import('./PolygonEditor'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-[13px] text-[color:var(--color-muted)]">
      Loading the editor…
    </div>
  ),
});

/**
 * Chooses which SURFACE the polygon editor is pointed at.
 *
 * A surface is one image with its own pixel coordinate space: the project site
 * plan (units with no floor — the plotted case) or one floor's plan (the
 * apartment case). "Mapped" is therefore counted per (unit, surface) pair and
 * never per unit: a duplex is legitimately drawn on two floors, and a unit
 * mapped upstairs is still unmapped downstairs.
 */

interface Surface {
  key: string;
  floor: Floor | null;
  building: BuildingWithFloors | null;
  label: string;
  sublabel: string;
  imageUrl: string | null;
  width: number | null;
  height: number | null;
  units: Unit[];
  mapped: number;
}

interface Props {
  project: Project;
  buildings: BuildingWithFloors[];
  units: Unit[];
  shapes: UnitShape[];
}

/**
 * Whether there is room for the editor at all: a 228px rail plus a canvas you
 * trace polygons on does not fit a phone. `null` until measured, so the editor
 * is never mounted on a narrow screen even for one frame — Leaflet initialised
 * into a 0px box stays broken.
 */
function useWideEnough(): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return wide;
}

export default function MappingShell({ project, buildings, units, shapes }: Props) {
  const wide = useWideEnough();
  const surfaces = useMemo<Surface[]>(() => {
    const shapedOn = (floorId: string | null, unitId: string) =>
      shapes.some((s) => s.floor_id === floorId && s.unit_id === unitId);

    const list: Surface[] = [];

    // The site plan is always offered: even in a tower project it is where
    // clubhouses, villas and anything drawn on the ground belongs.
    const siteUnits = units.filter((u) => !u.floor_id);
    list.push({
      key: 'site',
      floor: null,
      building: null,
      label: 'Site plan',
      sublabel: siteUnits.length ? `${siteUnits.length} on the ground` : 'nothing on the ground',
      imageUrl: project.site_plan_image_url,
      width: project.site_plan_width,
      height: project.site_plan_height,
      units: siteUnits,
      mapped: siteUnits.filter((u) => shapedOn(null, u.id)).length,
    });

    buildings.forEach((b) => {
      b.floors.forEach((f) => {
        const fUnits = units.filter((u) => u.floor_id === f.id);
        list.push({
          key: f.id,
          floor: f,
          building: b,
          label: `${b.name} · ${f.label}`,
          sublabel: fUnits.length ? `${fUnits.length} units` : 'no units yet',
          imageUrl: f.plan_image_url,
          width: f.plan_width,
          height: f.plan_height,
          units: fUnits,
          mapped: fUnits.filter((u) => shapedOn(f.id, u.id)).length,
        });
      });
    });

    return list;
  }, [project, buildings, units, shapes]);

  // Open on the first surface that has artwork AND unmapped units — the one
  // place there is actually work to do.
  const initial =
    surfaces.find((s) => s.imageUrl && s.mapped < s.units.length)?.key ??
    surfaces.find((s) => s.imageUrl)?.key ??
    surfaces[0]?.key ??
    'site';
  const [activeKey, setActiveKey] = useState(initial);

  const active = surfaces.find((s) => s.key === activeKey) ?? surfaces[0];

  // In a plotted or mixed project the site plan IS where inventory lives, so
  // an empty one is an invitation to draw, not an explanation of where else
  // to look.
  const drawsOnSite = project.kind === 'plotted' || project.kind === 'mixed' || buildings.length === 0;
  const totalUnmapped = surfaces.reduce((n, s) => n + (s.units.length - s.mapped), 0);

  // Half a layout off the side of a phone is worse than an honest refusal, and
  // the two things a phone IS good for from here are linked.
  if (wide === false) {
    return (
      <div className="flex h-full items-center justify-center p-5">
        <div className="panel max-w-md p-6 text-center">
          <p className="text-[15px] font-semibold">Mapping needs a wider screen</p>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[color:var(--color-muted)]">
            Units are traced by hand on the plan, which needs a mouse or a pen and room for
            the canvas. Open this project on a laptop to draw. Everything else — status,
            pricing, structure — works here.
          </p>
          <p className="mt-3 text-[12.5px] text-[color:var(--color-muted)]">
            {units.length === 0
              ? 'Nothing to draw yet.'
              : totalUnmapped === 0
                ? 'Everything is drawn.'
                : `${totalUnmapped} unit${totalUnmapped === 1 ? '' : 's'} still to draw.`}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Link href={`/admin/projects/${project.id}`} className="btn">Back to the project</Link>
            {units.length > 0 && (
              <Link href={`/admin/projects/${project.id}/inventory`} className="btn btn-ghost">
                Open inventory
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    // h-full, not h-dvh: the admin shell hands this exactly the height left
    // under the nav and the acting-as bar. h-dvh would push that far past the fold.
    <div className="grid h-full grid-cols-[228px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col border-r border-[color:var(--color-line)] bg-white">
        <div className="border-b border-[color:var(--color-line)] px-3.5 py-3">
          <Link
            href={`/admin/projects/${project.id}`}
            className="text-[12.5px] text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]"
          >
            ← {project.name}
          </Link>
          <p className="mt-1.5 text-[13.5px] font-semibold tracking-tight">Mapping</p>
          <p className="mt-0.5 text-[11.5px] text-[color:var(--color-muted)]">
            {units.length === 0
              ? 'Nothing to draw yet.'
              : totalUnmapped === 0
                ? 'Everything is drawn.'
                : `${totalUnmapped} unit${totalUnmapped === 1 ? '' : 's'} still to draw`}
          </p>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {surfaces.map((s) => {
            const on = s.key === active?.key;
            const done = s.units.length > 0 && s.mapped === s.units.length;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => setActiveKey(s.key)}
                  className={`w-full rounded-md px-2.5 py-2 text-left transition ${
                    on ? 'bg-[color:var(--color-accent-bg)]' : 'hover:bg-[color:var(--color-paper-2)]'
                  }`}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13px] font-medium">{s.label}</span>
                    <span
                      className="mono shrink-0 text-[10.5px]"
                      style={{
                        color: done
                          ? 'var(--color-available)'
                          : s.units.length
                            ? 'var(--color-muted)'
                            : 'var(--color-faint)',
                      }}
                    >
                      {s.units.length ? `${s.mapped}/${s.units.length}` : '—'}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-[color:var(--color-muted)]">
                    {s.imageUrl ? s.sublabel : 'no image yet'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <div className="min-w-0">
        {wide === null ? null : !active ? (
          <Empty
            title="Nothing to map yet"
            body="Add a building and its floors, or upload a site plan, and the surfaces appear here."
            projectId={project.id}
          />
        ) : !active.imageUrl ? (
          <Empty
            title={`${active.label} has no image`}
            body={
              active.floor
                ? 'Upload this floor’s plan from the project page — open the floor row and choose Plan. Units are drawn on that image, so its pixel size is the coordinate space.'
                : 'Upload the site plan from the project page. It is the image plots are drawn on.'
            }
            projectId={project.id}
          />
        ) : (
          /* ONE position in the tree, always. Rendering the editor from two
             different branches meant the first successful save (units 0 → 1)
             swapped <Empty> for <PolygonEditor> at this slot, so React tore
             down the whole editor subtree and remounted it — which is what
             dropped the plan image and the view. The empty-surface copy is a
             prop now, not a different element. */
          <PolygonEditor
            key={active.key}
            project={project}
            floor={active.floor}
            imageUrl={active.imageUrl}
            fallbackWidth={active.width}
            fallbackHeight={active.height}
            units={active.units}
            shapes={shapes}
            hint={
              active.units.length === 0
                ? {
                    title: `No units on ${active.label}`,
                    body: active.floor
                      ? 'Generate the units for this floor from the project page, then come back to draw them. You can also draw first and name each unit as you go.'
                      : drawsOnSite
                        ? 'Press D and trace a plot on the site plan, then give it a number and an area. Repeat for each plot — the identifier composes itself.'
                        : 'Nothing sits directly on the site plan yet. Units that belong to a floor are drawn on that floor’s plan instead — a clubhouse or a villa can still be drawn here.',
                  }
                : null
            }
          />
        )}
      </div>
    </div>
  );
}

function Empty({
  title, body, projectId,
}: {
  title: string;
  body: string;
  projectId: string;
}) {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="panel max-w-md p-7 text-center">
        <p className="text-[15px] font-semibold">{title}</p>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-[color:var(--color-muted)]">{body}</p>
        <Link href={`/admin/projects/${projectId}`} className="btn mt-5">
          Back to the project
        </Link>
      </div>
    </div>
  );
}
