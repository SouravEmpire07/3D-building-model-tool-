'use client';

import { useMemo, useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';
import { FLOOR_KINDS, FLOOR_KIND_LABEL, STATUS_COLOR } from '@/types/db';
import type { Database, Floor, FloorKind, Polygon, Project, Unit } from '@/types/db';
import type { BuildingWithFloors } from '@/lib/queries';
import { imageDims } from '@/lib/image-dims';
import { BUCKETS, fixedName, floorPath } from '@/lib/storage';
import FileUpload from '../FileUpload';
import UnitRows from '../UnitRows';
import Confirm from './Confirm';
import { isBasement, levelLabel, suggestedKind } from './levels';
import type { Mutator } from './useMutator';

/**
 * The stack of one building, top down.
 *
 * Two things make a thirty-storey tower a few clicks instead of a few hundred:
 * floors are created as a LEVEL RANGE, and every action after that works on a
 * SELECTION. Setting kinds and generating units are the same gesture as
 * deleting — tick the floors, then act — so there is one thing to learn.
 *
 * Level 0 is the ground floor 'G' and negative levels are basements. `kind`
 * says what a floor is FOR and is a separate fact: a basement car park is
 * level -1, kind `parking`.
 */

const MAX_RANGE = 80;

/**
 * Lay out N units as two banks either side of a corridor, in the floor plan's
 * own pixel space. A starting point that is roughly right beats an empty plan:
 * every polygon is dragged into place afterwards in the mapping editor.
 */
function layout(count: number, planW: number, planH: number): Polygon[] {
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

export default function FloorList({
  project, building, unitsByFloor, canEdit, mut, confirmKey, setConfirmKey,
}: {
  project: Project;
  building: BuildingWithFloors;
  unitsByFloor: Map<string, Unit[]>;
  canEdit: boolean;
  mut: Mutator;
  confirmKey: string | null;
  setConfirmKey: (k: string | null) => void;
}) {
  const db = useMemo(() => createBrowserClient(), []);

  const [fromLevel, setFromLevel] = useState('0');
  const [toLevel, setToLevel] = useState('9');
  const [newKind, setNewKind] = useState<FloorKind | null>(null);

  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [bulkKind, setBulkKind] = useState<FloorKind>('residential');

  const [openPlan, setOpenPlan] = useState<string | null>(null);
  const [openUnits, setOpenUnits] = useState<string | null>(null);

  const [uCount, setUCount] = useState('6');
  const [uArea, setUArea] = useState('1050');
  const [uBeds, setUBeds] = useState('2');
  const [uType, setUType] = useState('2BHK-A');

  /** Top down: the highest floor first, the deepest basement last. */
  const stack = useMemo(
    () => [...building.floors].sort((a, b) => b.level - a.level),
    [building.floors],
  );

  const from = Number(fromLevel);
  const to = Number(toLevel);
  const rangeKind = newKind ?? suggestedKind(
    Number.isFinite(from) ? from : 0,
    Number.isFinite(to) ? to : 0,
  );

  const chosen = stack.filter((f) => selected.has(f.id));
  const emptyIds = stack.filter((f) => (unitsByFloor.get(f.id) ?? []).length === 0).map((f) => f.id);

  async function addFloors() {
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) {
      mut.setError('Give a valid level range.'); return;
    }
    if (to - from > MAX_RANGE) {
      mut.setError(`That is more than ${MAX_RANGE} floors — split it up.`); return;
    }

    const existing = new Set(building.floors.map((f) => f.level));
    const rows: Database['public']['Tables']['floors']['Insert'][] = [];
    for (let level = from; level <= to; level += 1) {
      if (existing.has(level)) continue;
      rows.push({
        building_id: building.id,
        project_id: project.id,
        company_id: project.company_id,
        level,
        label: levelLabel(level),
        kind: rangeKind,
        plan_width: 1200,
        plan_height: 800,
      });
    }
    if (!rows.length) { mut.setError('Those levels already exist.'); return; }
    await mut.run(`floors-${building.id}`, async () => db.from('floors').insert(rows));
  }

  async function setKind(kind: FloorKind) {
    const ids = chosen.map((f) => f.id);
    if (!ids.length) return;
    const ok = await mut.run(`kind-${building.id}`, async () =>
      db.from('floors').update({ kind }).in('id', ids));
    if (ok) setSelected(new Set());
  }

  async function deleteFloors() {
    const ids = chosen.map((f) => f.id);
    if (!ids.length) return;
    setConfirmKey(null);
    const ok = await mut.run(`del-floors-${building.id}`, async () =>
      db.from('floors').delete().in('id', ids));
    if (ok) setSelected(new Set());
  }

  /**
   * Every selected floor that is still empty, in TWO round trips rather than
   * two per floor: one insert for all the units, one for all their shapes.
   * A polygon belongs to the (unit, surface) pair, which is why the shapes are
   * a second table and not a column.
   */
  async function generate() {
    const count = Number(uCount);
    if (!count || count < 1 || count > 40) { mut.setError('Between 1 and 40 units per floor.'); return; }
    const targets = chosen.filter((f) => (unitsByFloor.get(f.id) ?? []).length === 0);
    if (!targets.length) { mut.setError('Every floor selected already has units.'); return; }

    const ok = await mut.run(`gen-${building.id}`, async () => {
      const rows = targets.flatMap((f) => Array.from({ length: count }, (_, i) => ({
        project_id: project.id,
        company_id: project.company_id,
        building_id: building.id,
        floor_id: f.id,
        phase_id: building.phase_id,
        number: String(i + 1).padStart(2, '0'),
        area_sqft: Number(uArea) || 1000,
        bedrooms: Number(uBeds) || null,
        type_label: uType.trim() || null,
        status: 'available' as const,
      })));

      const { data: created, error } = await db
        .from('units').insert(rows).select('id,number,floor_id');
      if (error) return { error };
      if (!created) return { error: { message: 'Could not create the units.' } };

      const byFloor = new Map<string, { id: string; number: string }[]>();
      created.forEach((u) => {
        if (!u.floor_id) return;
        const l = byFloor.get(u.floor_id) ?? [];
        l.push({ id: u.id, number: u.number });
        byFloor.set(u.floor_id, l);
      });

      const shapes = targets.flatMap((f) => {
        const polys = layout(count, f.plan_width ?? 1200, f.plan_height ?? 800);
        return (byFloor.get(f.id) ?? [])
          .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }))
          .map((u, i) => ({
            unit_id: u.id,
            floor_id: f.id,
            company_id: project.company_id,
            polygon: polys[i],
            is_primary: true,
          }));
      });

      return db.from('unit_shapes').insert(shapes);
    });
    if (ok) setSelected(new Set());
  }

  async function updateFloor(f: Floor, patch: Partial<Floor>) {
    await mut.run(`plan-${f.id}`, async () => db.from('floors').update(patch).eq('id', f.id));
  }

  /**
   * Store a new plan size AND carry the existing polygons across to it.
   *
   * A floor plan's NATURAL pixel size IS the coordinate space its unit polygons
   * live in. Generated units are laid out against whatever size the floor had
   * at the time — 1200×800 when there was no plan yet — so replacing that with
   * a real drawing changes the space underneath them, and without this every
   * unit would silently land somewhere else on the new image.
   */
  async function setPlanDims(f: Floor, w: number, h: number) {
    const oldW = f.plan_width;
    const oldH = f.plan_height;
    const rescale = oldW && oldH && (oldW !== w || oldH !== h);

    if (rescale) {
      const { data: rows } = await db.from('unit_shapes').select('id,polygon').eq('floor_id', f.id);
      const sx = w / oldW;
      const sy = h / oldH;
      for (const row of rows ?? []) {
        const moved = (row.polygon as Polygon).map(
          ([x, y]) => [Math.round(x * sx), Math.round(y * sy)] as [number, number],
        );
        await db.from('unit_shapes').update({ polygon: moved }).eq('id', row.id);
      }
    }

    await updateFloor(f, { plan_width: w, plan_height: h });
  }

  function pick(ids: string[]) { setSelected(new Set(ids)); }

  return (
    <div>
      {canEdit && (
        <div className="flex flex-wrap items-end gap-2.5">
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">From level</span>
            <input className="pj-field pj-num w-[86px]" inputMode="numeric" value={fromLevel}
                   onChange={(e) => setFromLevel(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">To level</span>
            <input className="pj-field pj-num w-[86px]" inputMode="numeric" value={toLevel}
                   onChange={(e) => setToLevel(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Kind</span>
            <select className="pj-field w-auto" value={rangeKind}
                    onChange={(e) => setNewKind(e.target.value as FloorKind)}>
              {FLOOR_KINDS.map((k) => (
                <option key={k} value={k}>{FLOOR_KIND_LABEL[k]}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={`pj-btn pj-btn-ghost ${mut.busy(`floors-${building.id}`) ? 'pj-busy' : ''}`}
            disabled={mut.busy(`floors-${building.id}`)}
            onClick={() => { void addFloors(); }}
          >
            {mut.busy(`floors-${building.id}`) ? 'Adding' : 'Add floors'}
          </button>
          <p className="pj-hint basis-full">
            0 is G, −1 is B1. Levels that exist are skipped.
          </p>
        </div>
      )}

      {stack.length > 0 && (
        <>
          {canEdit && (
            <div className="mt-5 flex flex-wrap items-end gap-2.5">
              <p className="basis-full text-[13px] font-semibold">New units</p>
              <label className="flex flex-col gap-1.5">
                <span className="pj-label">Per floor</span>
                <input className="pj-field pj-num w-[72px]" inputMode="numeric" value={uCount}
                       onChange={(e) => setUCount(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="pj-label">Area ft²</span>
                <input className="pj-field pj-num w-[92px]" inputMode="numeric" value={uArea}
                       onChange={(e) => setUArea(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="pj-label">Beds</span>
                <input className="pj-field pj-num w-[64px]" inputMode="numeric" value={uBeds}
                       onChange={(e) => setUBeds(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="pj-label">Type</span>
                <input className="pj-field w-[120px]" value={uType}
                       onChange={(e) => setUType(e.target.value)} />
              </label>
              {chosen.length === 0 && (
                <p className="pj-hint basis-full">Tick floors below, then Generate units.</p>
              )}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[color:var(--pj-line-soft)] pb-1.5">
            <span className="text-[13px] font-semibold">Floors</span>
            <span className="pj-num pj-micro">{stack.length}</span>
            {canEdit && (
              <span className="ml-auto flex items-center gap-0.5">
                <button type="button" className="pj-btn pj-btn-quiet pj-btn-sm"
                        onClick={() => pick(stack.map((f) => f.id))}>
                  All
                </button>
                <button type="button" className="pj-btn pj-btn-quiet pj-btn-sm"
                        disabled={emptyIds.length === 0}
                        onClick={() => pick(emptyIds)}>
                  Empty
                </button>
                <button type="button" className="pj-btn pj-btn-quiet pj-btn-sm"
                        disabled={selected.size === 0}
                        onClick={() => pick([])}>
                  None
                </button>
              </span>
            )}
          </div>

          {canEdit && chosen.length > 0 && (
            <div className="st-bar pj-open mt-3">
              <span className="pj-num text-[12.5px] font-semibold">
                {chosen.length} selected
              </span>
              <select
                className="pj-field w-auto"
                aria-label="Floor kind"
                value={bulkKind}
                onChange={(e) => setBulkKind(e.target.value as FloorKind)}
              >
                {FLOOR_KINDS.map((k) => (
                  <option key={k} value={k}>{FLOOR_KIND_LABEL[k]}</option>
                ))}
              </select>
              <button
                type="button"
                className={`pj-btn pj-btn-ghost pj-btn-sm ${mut.busy(`kind-${building.id}`) ? 'pj-busy' : ''}`}
                disabled={mut.busy(`kind-${building.id}`)}
                onClick={() => { void setKind(bulkKind); }}
              >
                {mut.busy(`kind-${building.id}`) ? 'Setting' : 'Set kind'}
              </button>
              <button
                type="button"
                className={`pj-btn pj-btn-ghost pj-btn-sm ${mut.busy(`gen-${building.id}`) ? 'pj-busy' : ''}`}
                disabled={mut.busy(`gen-${building.id}`)}
                onClick={() => { void generate(); }}
              >
                {mut.busy(`gen-${building.id}`) ? 'Generating' : 'Generate units'}
              </button>
              <Confirm
                compact
                armed={confirmKey === `floors-${building.id}`}
                onArm={() => setConfirmKey(`floors-${building.id}`)}
                onCancel={() => setConfirmKey(null)}
                onConfirm={() => { void deleteFloors(); }}
                busy={mut.busy(`del-floors-${building.id}`)}
                trigger="Delete…"
                question={deleteQuestion(chosen, unitsByFloor)}
                action={`Delete ${chosen.length} floor${chosen.length === 1 ? '' : 's'}`}
              />
            </div>
          )}

          <ul className="mt-1 list-none p-0">
            {stack.map((f, i) => {
              const list = unitsByFloor.get(f.id) ?? [];
              const counts: Partial<Record<Unit['status'], number>> = {};
              list.forEach((u) => { counts[u.status] = (counts[u.status] ?? 0) + 1; });
              const firstBelow = isBasement(f.level) && (i === 0 || !isBasement(stack[i - 1].level));
              return (
                <li key={f.id}>
                  <div className="st-row flex-wrap" data-below={firstBelow ? 'true' : undefined}>
                    {canEdit && (
                      <input
                        type="checkbox"
                        className="st-check"
                        aria-label={`Select floor ${f.label}`}
                        checked={selected.has(f.id)}
                        onChange={(e) => setSelected((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(f.id); else next.delete(f.id);
                          return next;
                        })}
                      />
                    )}
                    <span className="pj-num w-8 shrink-0 text-right text-[13px] font-semibold">
                      {f.label}
                    </span>

                    <span className="flex h-[6px] w-20 shrink-0 overflow-hidden rounded-sm bg-[color:var(--pj-line-soft)]">
                      {(['available', 'negotiation', 'booked', 'sold', 'blocked'] as const).map((s) =>
                        counts[s] ? (
                          <i key={s} className="block h-full"
                             style={{ width: `${(counts[s]! / list.length) * 100}%`, background: STATUS_COLOR[s] }} />
                        ) : null,
                      )}
                    </span>

                    <span className="pj-num pj-micro shrink-0">
                      {list.length ? `${list.length} units` : 'empty'}
                    </span>

                    {f.kind !== 'residential' && <span className="st-tag">{FLOOR_KIND_LABEL[f.kind]}</span>}
                    {!f.plan_image_url && <span className="pj-micro shrink-0">no plan</span>}

                    <span className="ml-auto flex shrink-0 items-center gap-0.5">
                      {canEdit && (
                        <button
                          type="button"
                          className="pj-btn pj-btn-quiet pj-btn-sm"
                          aria-expanded={openPlan === f.id}
                          onClick={() => setOpenPlan(openPlan === f.id ? null : f.id)}
                        >
                          {openPlan === f.id ? 'Close' : 'Plan'}
                        </button>
                      )}
                      {list.length > 0 && (
                        <button
                          type="button"
                          className="pj-btn pj-btn-quiet pj-btn-sm"
                          aria-expanded={openUnits === f.id}
                          onClick={() => setOpenUnits(openUnits === f.id ? null : f.id)}
                        >
                          {openUnits === f.id ? 'Hide' : 'Units'}
                        </button>
                      )}
                    </span>
                  </div>

                  {openPlan === f.id && canEdit && (
                    <div className="pj-open px-2 pb-3 pt-2">
                      <FileUpload
                        bucket={BUCKETS.floorPlans}
                        variant="image"
                        label={`Floor plan — ${f.label}`}
                        hint={
                          f.plan_width && f.plan_height
                            ? `Coordinate space ${f.plan_width} × ${f.plan_height} px`
                            : 'Measured on upload.'
                        }
                        currentUrl={f.plan_image_url}
                        path={(file) =>
                          floorPath(project.company_id, project.id, f.id, fixedName('plan', file))
                        }
                        onPicked={async (file) => {
                          const dims = await imageDims(file);
                          if (dims) void setPlanDims(f, dims.width, dims.height);
                        }}
                        onUploaded={(url) => { void updateFloor(f, { plan_image_url: url }); }}
                        onRemove={() => { void updateFloor(f, { plan_image_url: null }); }}
                      />
                    </div>
                  )}

                  {openUnits === f.id && (
                    <div className="pj-open px-2 pb-3 pt-1">
                      <UnitRows units={list} canEdit={canEdit} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

        </>
      )}
    </div>
  );
}

/**
 * Names the loss exactly: the floors go, and so does everything drawn on them.
 * Thirty labels in a row is unreadable, so past six it says the span instead.
 */
function deleteQuestion(floors: Floor[], unitsByFloor: Map<string, Unit[]>): string {
  const units = floors.reduce((n, f) => n + (unitsByFloor.get(f.id) ?? []).length, 0);
  const what = floors.length === 1
    ? `Delete floor ${floors[0].label}?`
    : floors.length <= 6
      ? `Delete floors ${floors.map((f) => f.label).join(', ')}?`
      : `Delete ${floors.length} floors, ${floors[0].label} down to ${floors[floors.length - 1].label}?`;
  return units
    ? `${what} Their ${units} unit${units === 1 ? '' : 's'} and every polygon drawn on them go too.`
    : `${what} They are empty.`;
}
