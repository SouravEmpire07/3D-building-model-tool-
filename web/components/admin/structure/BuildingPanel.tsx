'use client';

import { useEffect, useMemo, useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';
import { BUILDING_KINDS, BUILDING_KIND_LABEL } from '@/types/db';
import type { Block, BuildingKind, Phase, Polygon, Project, Unit } from '@/types/db';
import type { BuildingWithFloors } from '@/lib/queries';
import Confirm from './Confirm';
import FloorList from './FloorList';
import FootprintPad from './FootprintPad';
import MonthField from './MonthField';
import { monthLabel } from './levels';
import type { Mutator } from './useMutator';

/** A tower is called "Tower A"; everything else is called what it is called. */
function buildingTitle(name: string, kind: BuildingKind): string {
  return kind === 'tower' ? `Tower ${name}` : name;
}

/**
 * One building: what it is, where it stands, when it hands over, and its stack.
 *
 * BLOCK AND PHASE ARE BOTH HERE AND THEY ARE DIFFERENT. A block is where the
 * tower STANDS (North Block); a phase is when it is SOLD (Phase 2). A tower has
 * at most one of each and they do not imply one another.
 *
 * Saving a phase carries it down to the tower's units, so `units.phase_id` is
 * the single answer to "what phase is this in" for a flat and for a plot alike
 * — a flat's phase is its tower's phase, and nothing else may set it.
 */
export default function BuildingPanel({
  project, building, blocks, phases, units, others, canEdit, mut, open, onToggle,
  confirmKey, setConfirmKey,
}: {
  project: Project;
  building: BuildingWithFloors;
  blocks: Block[];
  phases: Phase[];
  /** This building's units, already narrowed. */
  units: Unit[];
  /** The other buildings' footprints, as the backdrop for this one's. */
  others: { name: string; kind: BuildingKind; poly: Polygon }[];
  canEdit: boolean;
  mut: Mutator;
  open: boolean;
  onToggle: () => void;
  confirmKey: string | null;
  setConfirmKey: (k: string | null) => void;
}) {
  const db = useMemo(() => createBrowserClient(), []);

  const [name, setName] = useState(building.name);
  const [kind, setKind] = useState<BuildingKind>(building.kind);
  const [height, setHeight] = useState(String(building.floor_height_m));
  const [blockId, setBlockId] = useState(building.block_id ?? '');
  const [phaseId, setPhaseId] = useState(building.phase_id ?? '');
  const [possession, setPossession] = useState<string | null>(building.possession_date ?? null);
  const [footprint, setFootprint] = useState<Polygon | null>(building.footprint);
  const [saved, setSaved] = useState(false);

  // Re-seed when the server row itself changes — after our own save the values
  // already match, so this only ever undoes edits that were overtaken.
  const sig = [
    building.name, building.kind, building.floor_height_m, building.block_id,
    building.phase_id, building.possession_date, JSON.stringify(building.footprint),
  ].join('|');
  useEffect(() => {
    setName(building.name);
    setKind(building.kind);
    setHeight(String(building.floor_height_m));
    setBlockId(building.block_id ?? '');
    setPhaseId(building.phase_id ?? '');
    setPossession(building.possession_date ?? null);
    setFootprint(building.footprint);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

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

  const busyKey = `save-${building.id}`;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) { mut.setError('Give the building a name.'); return; }
    const nextPhase = phaseId || null;

    const ok = await mut.run(busyKey, async () => {
      const res = await db.from('buildings').update({
        name: clean,
        kind,
        floor_height_m: Number(height) || building.floor_height_m,
        block_id: blockId || null,
        phase_id: nextPhase,
        possession_date: possession,
        footprint,
        // Nothing edits is_sellable directly, so it follows the kind.
        is_sellable: kind === 'tower' || kind === 'villa',
      }).eq('id', building.id);
      if (res.error) return res;
      if (nextPhase !== (building.phase_id ?? null)) {
        return db.from('units').update({ phase_id: nextPhase }).eq('building_id', building.id);
      }
      return { error: null };
    });

    if (ok) {
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2200);
    }
  }

  async function remove() {
    setConfirmKey(null);
    await mut.run(`del-b-${building.id}`, async () =>
      db.from('buildings').delete().eq('id', building.id));
  }

  const blockName = blocks.find((b) => b.id === building.block_id)?.name ?? '';
  const phaseName = phases.find((p) => p.id === building.phase_id)?.name ?? '';
  const handover = monthLabel(building.possession_date);
  const title = buildingTitle(building.name, building.kind);

  return (
    <section className="border-b border-[color:var(--pj-line-soft)]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-1 rounded-md px-2 py-3 text-left hover:bg-[color:var(--pj-sunk)]"
      >
        <span className="text-[14px] font-semibold">{title}</span>
        {building.kind !== 'tower' && (
          <span className="st-tag">{BUILDING_KIND_LABEL[building.kind]}</span>
        )}
        {/* Beside the name, not stranded at the far end of a row that wraps. */}
        <span aria-hidden className="pj-micro">{open ? '▾' : '▸'}</span>
        <span className="ml-auto flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
          {blockName && <span className="pj-micro">{blockName}</span>}
          {phaseName && <span className="pj-micro">{phaseName}</span>}
          {handover && <span className="pj-num pj-micro">{handover}</span>}
          <span className="pj-num pj-micro">{building.floors.length} floors</span>
          <span className="pj-num pj-micro">{units.length} units</span>
        </span>
      </button>

      {open && (
        <div className="pj-open px-2 pb-6">
          <form onSubmit={save} className="grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
            <div className="flex flex-col gap-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="pj-label">Name</span>
                  <input className="pj-field" value={name} disabled={!canEdit}
                         onChange={(e) => setName(e.target.value)} />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="pj-label">Kind</span>
                  <select className="pj-field" value={kind} disabled={!canEdit}
                          onChange={(e) => setKind(e.target.value as BuildingKind)}>
                    {BUILDING_KINDS.map((k) => (
                      <option key={k} value={k}>{BUILDING_KIND_LABEL[k]}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="pj-label">Block</span>
                  <select className="pj-field" value={blockId} disabled={!canEdit}
                          onChange={(e) => setBlockId(e.target.value)}>
                    <option value="">—</option>
                    {blocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="pj-label">Phase</span>
                  <select className="pj-field" value={phaseId} disabled={!canEdit}
                          onChange={(e) => setPhaseId(e.target.value)}>
                    <option value="">—</option>
                    {phases.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="pj-label">Floor height (m)</span>
                  <input className="pj-field pj-num" inputMode="decimal" value={height}
                         disabled={!canEdit} onChange={(e) => setHeight(e.target.value)} />
                </label>
                <MonthField
                  label="Possession"
                  value={possession}
                  disabled={!canEdit}
                  onChange={setPossession}
                />
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    className={`pj-btn pj-btn-sm ${mut.busy(busyKey) ? 'pj-busy' : ''}`}
                    disabled={mut.busy(busyKey)}
                  >
                    {mut.busy(busyKey) ? 'Saving' : 'Save'}
                  </button>
                  {saved && <p role="status" className="pj-act-t pj-open text-[12.5px] font-medium">Saved</p>}
                </div>
              )}
            </div>

            <FootprintPad
              planUrl={project.site_plan_image_url}
              width={project.site_plan_width}
              height={project.site_plan_height}
              existing={others}
              value={footprint}
              onChange={setFootprint}
              readOnly={!canEdit}
              idle={canEdit ? 'Without one it cannot appear on the map.' : ''}
            />
          </form>

          <div className="mt-7">
            <FloorList
              project={project}
              building={building}
              unitsByFloor={unitsByFloor}
              canEdit={canEdit}
              mut={mut}
              confirmKey={confirmKey}
              setConfirmKey={setConfirmKey}
            />
          </div>

          {canEdit && (
            <div className="mt-7">
              <Confirm
                armed={confirmKey === `building-${building.id}`}
                onArm={() => setConfirmKey(`building-${building.id}`)}
                onCancel={() => setConfirmKey(null)}
                onConfirm={() => { void remove(); }}
                busy={mut.busy(`del-b-${building.id}`)}
                trigger="Delete this building…"
                question={
                  `Delete ${title}? Its ${building.floors.length} floor`
                  + `${building.floors.length === 1 ? '' : 's'} and ${units.length} unit`
                  + `${units.length === 1 ? '' : 's'} go with it, along with every polygon `
                  + 'drawn on them. This cannot be undone.'
                }
                action={`Delete ${title}`}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
