'use client';

import { useState } from 'react';
import type { Pt } from '@/lib/office/geometry';
import { OFFICE_STATUS_LABEL } from '@/lib/office/status';
import type { Advice } from '@/lib/office/status-advice';
import { nextUnitNumber, splitFloor } from '@/lib/office/units';
import { safeAction } from '@/lib/office/safe-action';
import type { Tool } from '@/lib/office/editor-state';
import type { PresetText } from '@/lib/office/editor-rules';
import { createUnitsAction } from '@/server/office/actions/office-units.actions';
import type { Building, Floor, Unit } from '@/types/db';
import type { OfficeUnit } from '@/types/office';
import { OutlineTools } from './TowerPanel';

/**
 * The Units tab's chooser and creation tools (Phase 4, design E4): pick a tower
 * and floor (each with a count of status/lease mismatches, E11), then make
 * units — the whole floor in one click, the floor split into N equal parts, or
 * a suite drawn on the plan. The selected unit's editor and leases sit below
 * (rendered by the workspace).
 */
export default function UnitsPanel({
  projectId, towers, towerId, setTowerId, floors, floorId, setFloorId, code, level, planRing,
  units, officeUnits, selectedUnit, setSelectedUnit, editing, canEdit, tool, onTool, preset, setPreset,
  mismatchByFloor, mismatchByTower, mismatchTotal, adviceFor, onClearEditing, onSaved, onError,
}: {
  projectId: string;
  towers: Building[];
  towerId: string | null;
  setTowerId(id: string): void;
  floors: Floor[];
  floorId: string | null;
  setFloorId(id: string): void;
  code: string | null;
  level: number | null;
  planRing: Pt[] | null;
  units: Unit[];
  officeUnits: Map<string, OfficeUnit>;
  selectedUnit: string | null;
  setSelectedUnit(id: string | null): void;
  editing: Pt[] | null;
  canEdit: boolean;
  tool: Tool;
  onTool(t: Tool): void;
  preset: PresetText;
  setPreset(p: PresetText): void;
  mismatchByFloor: Map<string, number>;
  mismatchByTower: Map<string, number>;
  mismatchTotal: number | null;
  adviceFor(u: Unit): Advice;
  onClearEditing(): void;
  onSaved(msg: string, selectId?: string | null): void;
  onError(msg: string): void;
}) {
  const [parts, setParts] = useState('2');
  const [busy, setBusy] = useState(false);
  const flag = (n: number | undefined) => (n ? ` · ${n} to check` : '');
  const sortedFloors = [...floors].sort((a, b) => b.level - a.level);
  const taken = units.map((u) => u.number);

  async function create(list: { polygon: Pt[]; unitType: 'whole_floor' | 'part_floor' | 'suite' }[], msg: string) {
    if (!floorId || !code || level === null) { onError('Give this tower a code first (Tower tab → Code), so its units can be named.'); return; }
    const names: string[] = [...taken];
    const items = list.map((u) => {
      const nn = nextUnitNumber(names, code, level);
      names.push(`${code}-${level < 0 ? `B${-level}` : String(level).padStart(2, '0')}${nn}`);
      return { nn, polygon: u.polygon, unitType: u.unitType, seatCapacity: null };
    });
    setBusy(true);
    const r = await safeAction(createUnitsAction({ projectId, floorId, units: items }));
    setBusy(false);
    if (!r.ok) { onError(r.error); return; }
    onClearEditing();
    onSaved(msg, r.data.ids[0] ?? null);
  }

  return (
    <div>
      <section className="oe-section">
        {mismatchTotal !== null && (
          <p className={mismatchTotal ? 'pj-alert-t oe-msg' : 'pj-micro'}>
            {mismatchTotal ? (mismatchTotal === 1 ? '1 unit in this compound has a status that disagrees with its leases.' : `${mismatchTotal} units in this compound have a status that disagrees with their leases.`) : 'Every unit\'s status agrees with its leases.'}
          </p>
        )}
        <div className="oe-row">
          <label><span className="pj-label">Tower</span>
            <select className="pj-field" value={towerId ?? ''} onChange={(e) => setTowerId(e.target.value)}>
              <option value="" disabled>Choose…</option>
              {towers.map((t) => <option key={t.id} value={t.id}>{t.name}{flag(mismatchByTower.get(t.id))}</option>)}
            </select></label>
          <label><span className="pj-label">Floor</span>
            <select className="pj-field" value={floorId ?? ''} disabled={!towerId} onChange={(e) => setFloorId(e.target.value)}>
              <option value="" disabled>Choose…</option>
              {sortedFloors.map((f) => <option key={f.id} value={f.id}>{f.label}{flag(mismatchByFloor.get(f.id))}</option>)}
            </select></label>
        </div>
        {towerId && !code && <p className="pj-alert-t oe-msg">This tower has no code yet. Set one in the Tower tab so its units can be named.</p>}
      </section>

      {canEdit && floorId && planRing && (
        <section className="oe-section">
          <h3 className="pj-h3">Add units</h3>
          <div className="oe-row">
            <button type="button" className="pj-btn pj-btn-sm" disabled={busy || units.length > 0}
              title={units.length > 0 ? 'This floor already has units' : undefined}
              onClick={() => void create([{ polygon: planRing, unitType: 'whole_floor' }], 'Whole-floor unit added.')}>
              Whole floor
            </button>
            <label className="flex items-center gap-1.5"><span className="pj-micro">Split into</span>
              <input className="pj-field oe-num" inputMode="numeric" value={parts} onChange={(e) => setParts(e.target.value)} /></label>
            <button type="button" className="pj-btn pj-btn-sm" disabled={busy || units.length > 0}
              onClick={() => {
                const n = Number(parts);
                if (!Number.isInteger(n) || n < 2 || n > 20) { onError('Split into 2 to 20 parts.'); return; }
                void create(splitFloor(planRing, n).map((p) => ({ polygon: p, unitType: 'part_floor' })), `Floor split into ${n} units.`);
              }}>
              Split
            </button>
          </div>
          <span className="pj-micro">Or draw a suite:</span>
          <OutlineTools tool={tool} onTool={onTool} preset={preset} setPreset={setPreset} />
          {editing && !selectedUnit && (
            <div className="oe-row">
              <button type="button" className="pj-btn" disabled={busy} onClick={() => void create([{ polygon: editing, unitType: 'suite' }], 'Suite added.')}>
                Save as a new unit
              </button>
              <button type="button" className="pj-btn pj-btn-quiet" onClick={onClearEditing}>Discard</button>
            </div>
          )}
        </section>
      )}

      {floorId && (
        <section className="oe-section">
          <h3 className="pj-h3">Units on this floor</h3>
          {units.length === 0 && <p className="pj-micro">None yet.</p>}
          <div className="oe-list">
            {[...units].sort((a, b) => a.number.localeCompare(b.number)).map((u) => {
              const o = officeUnits.get(u.id);
              const a = adviceFor(u);
              return (
                <button key={u.id} type="button" className="oe-list-row text-left" aria-current={u.id === selectedUnit}
                  onClick={() => setSelectedUnit(u.id === selectedUnit ? null : u.id)}>
                  <span className="flex-1 font-semibold">{u.identifier}</span>
                  <span className="pj-micro">{o ? OFFICE_STATUS_LABEL[o.office_status] : '—'}</span>
                  {a?.mismatch && <span className="pj-micro pj-alert-t">check</span>}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
