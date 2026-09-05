'use client';

import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import { STATUS_COLOR } from '@/types/db';
import type { BuildingKind, Database, Floor, Polygon, Project, Unit } from '@/types/db';
import type { BuildingWithFloors } from '@/lib/queries';
import UnitRows from './UnitRows';

interface Props {
  project: Project;
  buildings: BuildingWithFloors[];
  units: Unit[];
}

const BUILDING_KINDS: BuildingKind[] = ['tower', 'villa', 'clubhouse', 'amenity'];

export default function StructureEditor({ project, buildings, units }: Props) {
  const router = useRouter();
  const db = useMemo(() => createBrowserClient(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openBuilding, setOpenBuilding] = useState<string | null>(buildings[0]?.id ?? null);
  const [openFloor, setOpenFloor] = useState<string | null>(null);

  const unitsByFloor = useMemo(() => {
    const m = new Map<string, Unit[]>();
    units.forEach((u) => {
      if (!u.floor_id) return;
      const l = m.get(u.floor_id) ?? [];
      l.push(u);
      m.set(u.floor_id, l);
    });
    return m;
  }, [units]);

  async function run(key: string, fn: () => Promise<{ error: { message: string } | null }>) {
    setBusy(key);
    setError(null);
    const { error: err } = await fn();
    setBusy(null);
    if (err) { setError(err.message); return false; }
    router.refresh();
    return true;
  }

  // ── buildings ──────────────────────────────────────────────────────────
  const [bName, setBName] = useState('');
  const [bKind, setBKind] = useState<BuildingKind>('tower');
  const [bHeight, setBHeight] = useState('3.2');
  const [footprint, setFootprint] = useState<Polygon | null>(null);

  async function addBuilding() {
    if (!bName.trim()) { setError('Give the building a name.'); return; }
    const ok = await run('add-building', async () =>
      db.from('buildings').insert({
        project_id: project.id,
        company_id: project.company_id,
        name: bName.trim(),
        kind: bKind,
        floor_height_m: Number(bHeight) || 3.2,
        footprint,
        is_sellable: bKind === 'tower' || bKind === 'villa',
        display_order: buildings.length + 1,
      }),
    );
    if (ok) { setBName(''); setFootprint(null); }
  }

  // ── floors ─────────────────────────────────────────────────────────────
  const [fromLevel, setFromLevel] = useState('0');
  const [toLevel, setToLevel] = useState('9');

  async function addFloors(b: BuildingWithFloors) {
    const from = Number(fromLevel);
    const to = Number(toLevel);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) {
      setError('Give a valid level range.'); return;
    }
    if (to - from > 80) { setError('That is more than 80 floors — split it up.'); return; }

    const existing = new Set(b.floors.map((f) => f.level));
    const rows: Database['public']['Tables']['floors']['Insert'][] = [];
    for (let level = from; level <= to; level += 1) {
      if (existing.has(level)) continue;
      rows.push({
        building_id: b.id,
        project_id: project.id,
        company_id: project.company_id,
        level,
        // Ground is 'G' by convention; everything else is its own number.
        label: level === 0 ? 'G' : String(level),
        kind: 'residential' as const,
        plan_width: 1200,
        plan_height: 800,
      });
    }
    if (!rows.length) { setError('Those floors already exist.'); return; }
    await run(`floors-${b.id}`, async () => db.from('floors').insert(rows));
  }

  // ── units ──────────────────────────────────────────────────────────────
  const [uCount, setUCount] = useState('6');
  const [uArea, setUArea] = useState('1050');
  const [uBeds, setUBeds] = useState('2');
  const [uType, setUType] = useState('2BHK-A');

  /**
   * Lay out N units as two banks either side of a corridor, and give each one a
   * polygon on its floor. Doing this per floor is what makes a 30-storey tower
   * a few clicks instead of hundreds of forms.
   */
  function layout(count: number, planW = 1200, planH = 800): Polygon[] {
    const perBank = Math.ceil(count / 2);
    const inset = 80;
    const gap = 20;
    const bankH = (planH - inset * 2 - 80) / 2;
    const colW = (planW - inset * 2 - gap * (perBank - 1)) / perBank;
    const out: Polygon[] = [];
    for (let i = 0; i < count; i += 1) {
      const bank = Math.floor(i / perBank);
      const col = i % perBank;
      const x0 = inset + col * (colW + gap);
      const x1 = x0 + colW;
      const y0 = bank === 0 ? inset : inset + bankH + 80;
      const y1 = y0 + bankH;
      out.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    }
    return out;
  }

  async function generateUnits(b: BuildingWithFloors, f: Floor) {
    const count = Number(uCount);
    if (!count || count < 1 || count > 40) { setError('Between 1 and 40 units per floor.'); return; }
    const polys = layout(count, f.plan_width ?? 1200, f.plan_height ?? 800);

    setBusy(`units-${f.id}`);
    setError(null);

    const rows = Array.from({ length: count }, (_, i) => ({
      project_id: project.id,
      company_id: project.company_id,
      building_id: b.id,
      floor_id: f.id,
      number: String(i + 1).padStart(2, '0'),
      area_sqft: Number(uArea) || 1000,
      bedrooms: Number(uBeds) || null,
      type_label: uType.trim() || null,
      status: 'available' as const,
    }));

    const { data: created, error: insErr } = await db.from('units').insert(rows).select('id,number');
    if (insErr || !created) { setBusy(null); setError(insErr?.message ?? 'Could not create units.'); return; }

    // Shapes are a separate table because a polygon belongs to the
    // (unit, surface) pair — that is what allows a duplex later.
    const shapeRows = created
      .sort((a, b2) => a.number.localeCompare(b2.number))
      .map((u, i) => ({
        unit_id: u.id,
        floor_id: f.id,
        company_id: project.company_id,
        polygon: polys[i],
        is_primary: true,
      }));

    const { error: shapeErr } = await db.from('unit_shapes').insert(shapeRows);
    setBusy(null);
    if (shapeErr) { setError(shapeErr.message); return; }
    router.refresh();
  }

  async function deleteFloor(f: Floor) {
    await run(`del-floor-${f.id}`, async () => db.from('floors').delete().eq('id', f.id));
  }

  async function deleteBuilding(id: string) {
    await run(`del-b-${id}`, async () => db.from('buildings').delete().eq('id', id));
  }

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <p className="rounded-md bg-[#fdecec] px-3 py-2 text-[13px] font-medium text-[color:var(--color-booked)]">
          {error}
        </p>
      )}

      {/* existing buildings */}
      {buildings.map((b) => {
        const bUnits = units.filter((u) => u.building_id === b.id);
        const open = openBuilding === b.id;
        return (
          <section key={b.id} className="panel overflow-hidden">
            <button type="button" onClick={() => setOpenBuilding(open ? null : b.id)}
                    className="flex w-full items-center gap-3 p-4 text-left hover:bg-[color:var(--color-paper-2)]">
              <span className="text-[15px] font-semibold tracking-tight">
                {b.kind === 'tower' ? `Tower ${b.name}` : b.name}
              </span>
              <span className="mono rounded bg-[color:var(--color-paper-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-muted)]">
                {b.kind}
              </span>
              <span className="mono ml-auto text-[12.5px] text-[color:var(--color-muted)]">
                {b.floors.length} floors · {bUnits.length} units · {b.floor_height_m} m
              </span>
              <span className="text-[color:var(--color-faint)]">{open ? '▾' : '▸'}</span>
            </button>

            {open && (
              <div className="border-t border-[color:var(--color-line-soft)] p-4">
                {!b.footprint && (
                  <p className="mb-3 rounded-md bg-[#fdf3e3] px-3 py-2 text-[12.5px] text-[#a8620b]">
                    No footprint yet — this building can&rsquo;t appear on the map. Draw one when
                    adding a building, or re-add it with a footprint.
                  </p>
                )}

                {/* add floors */}
                <div className="flex flex-wrap items-end gap-2.5 rounded-lg bg-[color:var(--color-paper)] p-3">
                  <label className="flex flex-col gap-1">
                    <span className="hd">From level</span>
                    <input className="field mono w-24" inputMode="numeric" value={fromLevel}
                           onChange={(e) => setFromLevel(e.target.value)} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="hd">To level</span>
                    <input className="field mono w-24" inputMode="numeric" value={toLevel}
                           onChange={(e) => setToLevel(e.target.value)} />
                  </label>
                  <button type="button" className="btn" disabled={busy === `floors-${b.id}`}
                          onClick={() => addFloors(b)}>
                    {busy === `floors-${b.id}` ? 'Adding…' : 'Add floors'}
                  </button>
                  <p className="basis-full text-[11.5px] text-[color:var(--color-muted)]">
                    Level 0 is labelled G. Existing levels are skipped, so it&rsquo;s safe to re-run.
                  </p>
                </div>

                {/* floors */}
                {b.floors.length > 0 && (
                  <>
                    <div className="mt-4 flex flex-wrap items-end gap-2.5 rounded-lg bg-[color:var(--color-paper)] p-3">
                      <label className="flex flex-col gap-1">
                        <span className="hd">Units / floor</span>
                        <input className="field mono w-20" inputMode="numeric" value={uCount}
                               onChange={(e) => setUCount(e.target.value)} />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="hd">Area ft²</span>
                        <input className="field mono w-24" inputMode="numeric" value={uArea}
                               onChange={(e) => setUArea(e.target.value)} />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="hd">Beds</span>
                        <input className="field mono w-16" inputMode="numeric" value={uBeds}
                               onChange={(e) => setUBeds(e.target.value)} />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="hd">Type label</span>
                        <input className="field w-32" value={uType}
                               onChange={(e) => setUType(e.target.value)} />
                      </label>
                      <p className="basis-full text-[11.5px] text-[color:var(--color-muted)]">
                        Generating lays the units out either side of a corridor and draws their
                        polygons. Edit any of them afterwards.
                      </p>
                    </div>

                    <ul className="mt-3 flex flex-col gap-1">
                      {[...b.floors].reverse().map((f) => {
                        const list = unitsByFloor.get(f.id) ?? [];
                        const counts: Partial<Record<Unit['status'], number>> = {};
                        list.forEach((u) => { counts[u.status] = (counts[u.status] ?? 0) + 1; });
                        return (
                          <li key={f.id} className="rounded-md">
                            <div className="flex items-center gap-3 rounded-md px-2.5 py-1.5 hover:bg-[color:var(--color-paper-2)]">
                            <span className="mono w-10 text-right text-[12.5px] font-semibold">{f.label}</span>
                            <span className="flex h-[6px] w-24 overflow-hidden rounded-sm bg-[color:var(--color-line)]">
                              {(['available', 'negotiation', 'booked', 'sold', 'blocked'] as const).map((s) =>
                                counts[s] ? (
                                  <i key={s} className="block h-full"
                                     style={{ width: `${(counts[s]! / list.length) * 100}%`, background: STATUS_COLOR[s] }} />
                                ) : null,
                              )}
                            </span>
                            <span className="mono text-[12px] text-[color:var(--color-muted)]">
                              {list.length ? `${list.length} units` : 'empty'}
                            </span>
                            <div className="ml-auto flex gap-1.5">
                              {list.length === 0 && (
                                <button type="button" disabled={busy === `units-${f.id}`}
                                        onClick={() => generateUnits(b, f)}
                                        className="rounded border border-[color:var(--color-line)] px-2 py-1 text-[11.5px] font-medium hover:bg-white">
                                  {busy === `units-${f.id}` ? 'Generating…' : 'Generate units'}
                                </button>
                              )}
                              {list.length > 0 && (
                                <button type="button"
                                        onClick={() => setOpenFloor(openFloor === f.id ? null : f.id)}
                                        className="rounded border border-[color:var(--color-line)] px-2 py-1 text-[11.5px] font-medium hover:bg-white">
                                  {openFloor === f.id ? 'Hide units' : 'Units'}
                                </button>
                              )}
                              <button type="button" onClick={() => deleteFloor(f)}
                                      className="rounded border border-[color:var(--color-line)] px-2 py-1 text-[11.5px] font-medium text-[color:var(--color-muted)] hover:bg-white hover:text-[color:var(--color-booked)]">
                                Delete
                              </button>
                            </div>
                            </div>
                            {openFloor === f.id && (
                              <div className="px-2.5 pb-2.5 pt-1">
                                <UnitRows units={list} />
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}

                <button type="button" onClick={() => deleteBuilding(b.id)}
                        className="mt-4 text-[12.5px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--color-booked)]">
                  Delete this building and everything in it
                </button>
              </div>
            )}
          </section>
        );
      })}

      {/* add building */}
      <section className="panel p-5">
        <h2 className="text-[15px] font-semibold tracking-tight">Add a building</h2>
        <p className="mt-0.5 text-[12.5px] text-[color:var(--color-muted)]">
          Drag on the site to place its footprint. That outline plus the floor height is
          everything the 3D massing needs — you never upload a render.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto]">
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="hd">Name</span>
              <input className="field" value={bName} onChange={(e) => setBName(e.target.value)}
                     placeholder="A" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="hd">Kind</span>
                <select className="field" value={bKind}
                        onChange={(e) => setBKind(e.target.value as BuildingKind)}>
                  {BUILDING_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="hd">Floor height (m)</span>
                <input className="field mono" inputMode="decimal" value={bHeight}
                       onChange={(e) => setBHeight(e.target.value)} />
              </label>
            </div>
            <button type="button" className="btn self-start" disabled={busy === 'add-building'}
                    onClick={addBuilding}>
              {busy === 'add-building' ? 'Adding…' : 'Add building'}
            </button>
          </div>

          <FootprintPad
            width={project.site_plan_width ?? 2000}
            height={project.site_plan_height ?? 1400}
            existing={buildings.map((b) => b.footprint).filter(Boolean) as Polygon[]}
            value={footprint}
            onChange={setFootprint}
          />
        </div>
      </section>
    </div>
  );
}

/**
 * Drag a rectangle in site-plan pixel space. Deliberately not a full polygon
 * tool: a rectangle covers almost every tower footprint, and the general
 * polygon editor belongs with the floor-plan drawing work.
 */
function FootprintPad({
  width, height, existing, value, onChange,
}: {
  width: number; height: number; existing: Polygon[];
  value: Polygon | null; onChange: (p: Polygon | null) => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);

  const VIEW_W = 300;
  const scale = VIEW_W / width;
  const VIEW_H = height * scale;

  function at(e: React.PointerEvent) {
    const r = ref.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(width, ((e.clientX - r.left) / r.width) * width)),
      y: Math.max(0, Math.min(height, ((e.clientY - r.top) / r.height) * height)),
    };
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="hd">Footprint</span>
      <svg
        ref={ref}
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: VIEW_W, height: VIEW_H, touchAction: 'none' }}
        className="rounded-lg border border-[color:var(--color-line)] bg-white"
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          const p = at(e);
          setDrag(p);
          onChange(null);
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          const p = at(e);
          onChange([
            [drag.x, drag.y], [p.x, drag.y], [p.x, p.y], [drag.x, p.y],
          ]);
        }}
        onPointerUp={() => setDrag(null)}
      >
        {existing.map((poly, i) => (
          <polygon key={i} points={poly.map((p) => p.join(',')).join(' ')}
                   fill="var(--color-mass)" fillOpacity="0.35" stroke="var(--color-mass-edge)"
                   strokeWidth={width / 300} />
        ))}
        {value && (
          <polygon points={value.map((p) => p.join(',')).join(' ')}
                   fill="var(--color-accent)" fillOpacity="0.25"
                   stroke="var(--color-accent)" strokeWidth={width / 200} />
        )}
      </svg>
      <span className="text-[11px] text-[color:var(--color-muted)]">
        {value ? 'Drag again to redraw.' : 'Drag to draw. Grey shapes are existing buildings.'}
      </span>
    </div>
  );
}
