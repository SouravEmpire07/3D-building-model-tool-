'use client';

import { useRef, useState } from 'react';
import FileUpload from '@/components/admin/FileUpload';
import { bbox, type Pt } from '@/lib/office/geometry';
import { imageDims } from '@/lib/image-dims';
import { safeAction } from '@/lib/office/safe-action';
import type { Tool } from '@/lib/office/editor-state';
import { BUCKETS, fixedName, floorPath } from '@/lib/storage';
import {
  applyFloorRangeAction, setFloorLabelAction, setFloorPlanAction,
} from '@/server/office/actions/office-editor.actions';
import type { Building, Floor } from '@/types/db';
import type { OfficeFloor } from '@/types/office';
import { FloorDetails } from './LevelDetails';
import { sharedOutline, type PresetText } from '@/lib/office/editor-rules';
import { OutlineTools } from './TowerPanel';

/**
 * A tower's floors: labels, per-range overrides of outline and height
 * ("floors 3–12 use this shape", "G–2 are 5 m"), a plan image per floor and the
 * placeholder details. Each floor in a range stores its own outline / height
 * (design D8); a floor without one uses the tower's.
 *
 * Changing the outline of floors that have units on a plan image stretches the
 * image and its units with the new shape (design D14) — warned before applying.
 */

type OutlineMode = 'keep' | 'base' | 'draw';
type HeightMode = 'keep' | 'default' | 'set';

type Props = {
  projectId: string;
  companyId: string;
  tower: Building;
  floors: Floor[];
  officeFloors: Map<string, OfficeFloor>;
  unitsOn: Map<string, number>;
  editing: Pt[] | null;
  canEdit: boolean;
  tool: Tool;
  preset: PresetText;
  setPreset(p: PresetText): void;
  onTool(t: Tool): void;
  onStartEdit(ring: Pt[]): void;
  onClearEditing(): void;
  onDrawMode(on: boolean): void;
  onSaved(msg: string): void;
  onError(msg: string): void;
};

const aspect = (p: Pt[]) => { const b = bbox(p); return (b.x1 - b.x0) / Math.max(1e-9, b.y1 - b.y0); };

export default function OfficeFloorList(p: Props) {
  const base = p.tower.footprint as Pt[];
  const sorted = [...p.floors].sort((a, b) => b.level - a.level);
  const levels = sorted.map((f) => f.level).sort((a, b) => a - b);
  const [from, setFrom] = useState(levels.find((l) => l >= 0) ?? levels[0] ?? 0);
  const [to, setTo] = useState(levels[levels.length - 1] ?? 0);
  const [outlineMode, setOutlineModeRaw] = useState<OutlineMode>('keep');
  const [heightMode, setHeightMode] = useState<HeightMode>('keep');
  const [heightVal, setHeightVal] = useState(String(p.tower.floor_height_m ?? 4));
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = useRef<Record<string, { width: number; height: number } | null>>({});

  const setOutlineMode = (m: OutlineMode) => {
    setOutlineModeRaw(m);
    p.onDrawMode(m === 'draw');
    if (m !== 'draw') p.onClearEditing();
  };

  const [lo, hi] = from <= to ? [from, to] : [to, from];
  const inRange = p.floors.filter((f) => f.level >= lo && f.level <= hi);
  const shared = sharedOutline(inRange, base);
  const stretched = outlineMode !== 'keep'
    ? inRange.filter((f) => {
      if (!f.plan_image_url || !(p.unitsOn.get(f.id) ?? 0)) return false;
      const next = outlineMode === 'base' ? base : p.editing;
      if (!next) return false;
      const now = (f.outline as Pt[] | null) ?? base;
      return Math.abs(aspect(next) / aspect(now) - 1) > 0.05;
    })
    : [];

  async function go<T>(call: Promise<{ ok: true; data: T } | { ok: false; error: string }>, ok: string) {
    setBusy(true);
    const r = await safeAction(call);
    setBusy(false);
    if (r.ok) p.onSaved(ok); else p.onError(r.error);
    return r.ok;
  }

  async function apply() {
    if (outlineMode === 'draw' && !p.editing) { p.onError('Draw the outline for these floors first.'); return; }
    const ok = await go(applyFloorRangeAction({
      projectId: p.projectId, buildingId: p.tower.id, from, to,
      outline: outlineMode === 'draw' ? p.editing : outlineMode === 'base' ? 'base' : null,
      height: heightMode === 'set' ? Number(heightVal) : heightMode === 'default' ? 'default' : null,
    }), 'Floors updated.');
    if (ok) setOutlineMode('keep');
  }

  const label = (l: number) => sorted.find((f) => f.level === l)?.label ?? String(l);

  return (
    <div>
      {p.canEdit && (
        <section className="oe-section">
          <h3 className="pj-h3">Change a range of floors</h3>
          <div className="oe-row">
            <label><span className="pj-label">From</span>
              <select className="pj-field" value={from} onChange={(e) => setFrom(Number(e.target.value))}>
                {levels.map((l) => <option key={l} value={l}>{label(l)}</option>)}
              </select></label>
            <label><span className="pj-label">To</span>
              <select className="pj-field" value={to} onChange={(e) => setTo(Number(e.target.value))}>
                {levels.map((l) => <option key={l} value={l}>{label(l)}</option>)}
              </select></label>
          </div>
          <div className="oe-row">
            <label><span className="pj-label">Outline</span>
              <select className="pj-field" value={outlineMode} onChange={(e) => setOutlineMode(e.target.value as OutlineMode)}>
                <option value="keep">Keep as is</option>
                <option value="draw">Draw a shape for these floors</option>
                <option value="base">Use the tower&apos;s base outline</option>
              </select></label>
            <label><span className="pj-label">Height</span>
              <select className="pj-field" value={heightMode} onChange={(e) => setHeightMode(e.target.value as HeightMode)}>
                <option value="keep">Keep as is</option>
                <option value="set">Set a height</option>
                <option value="default">Use the tower&apos;s ({p.tower.floor_height_m ?? 4} m)</option>
              </select></label>
            {heightMode === 'set' && (
              <label><span className="pj-label">Metres</span>
                <input className="pj-field oe-num" inputMode="decimal" value={heightVal} onChange={(e) => setHeightVal(e.target.value)} /></label>
            )}
          </div>
          {outlineMode === 'draw' && (
            <div className="flex flex-col gap-2">
              <div className="oe-row">
                {shared && shared !== base && (
                  <button type="button" className="pj-btn pj-btn-sm" onClick={() => p.onStartEdit(shared)}>Start from these floors&apos; outline</button>
                )}
                <button type="button" className="pj-btn pj-btn-sm" onClick={() => p.onStartEdit(base)}>Start from the base outline</button>
              </div>
              <OutlineTools tool={p.tool} onTool={p.onTool} preset={p.preset} setPreset={p.setPreset} />
              <p className="pj-micro">The base outline and the tower&apos;s own floor outlines show dashed on the pad.</p>
            </div>
          )}
          {stretched.length > 0 && (
            <p className="pj-alert-t oe-msg">
              {stretched.map((f) => f.label).join(', ')}: units sit on a floor plan image there; the image and its units
              will stretch to the new shape.
            </p>
          )}
          <div>
            <button type="button" className="pj-btn" disabled={busy || (outlineMode === 'keep' && heightMode === 'keep')} onClick={() => void apply()}>
              Apply to {lo === hi ? label(lo) : `${label(lo)}–${label(hi)}`}
            </button>
          </div>
        </section>
      )}

      <section className="oe-section">
        <h3 className="pj-h3">Floors of {p.tower.name}</h3>
        <div className="oe-list">
          {sorted.map((f) => {
            const own = p.officeFloors.get(f.id)?.floor_height_m;
            const units = p.unitsOn.get(f.id) ?? 0;
            return (
              <div key={f.id}>
                <div className="oe-list-row">
                  <input
                    className="pj-field oe-num"
                    aria-label={`Label of level ${f.level}`}
                    defaultValue={f.label}
                    disabled={!p.canEdit}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== f.label) void go(setFloorLabelAction({ projectId: p.projectId, floorId: f.id, label: v }), 'Label saved.');
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  />
                  <span className="pj-micro flex-1">
                    {own ? `${own} m` : `default ${p.tower.floor_height_m ?? 4} m`}
                    {f.outline ? ' · own outline' : ''}
                    {f.plan_image_url ? ' · plan image' : ''}
                    {units ? ` · ${units} ${units === 1 ? 'unit' : 'units'}` : ''}
                  </span>
                  <button type="button" className="pj-btn pj-btn-sm pj-btn-quiet" onClick={() => setOpen(open === f.id ? null : f.id)}>
                    {open === f.id ? 'Close' : 'Plan & details'}
                  </button>
                </div>
                {open === f.id && (
                  <div className="flex flex-col gap-3 py-3">
                    {p.canEdit && (
                      <FileUpload
                        bucket={BUCKETS.floorPlans}
                        variant="image"
                        label={`Floor plan for ${f.label}`}
                        hint={f.plan_width && f.plan_height ? `Plan space: ${f.plan_width} × ${f.plan_height} px` : 'Measured on upload'}
                        currentUrl={f.plan_image_url}
                        disabled={busy}
                        path={(file) => floorPath(p.companyId, p.projectId, f.id, fixedName('plan', file))}
                        onPicked={async (file) => { picked.current[f.id] = await imageDims(file); }}
                        onUploaded={(url) => {
                          const d = picked.current[f.id];
                          picked.current[f.id] = null;
                          if (!d) { p.onError('That image could not be measured. Try another file.'); return; }
                          void go(setFloorPlanAction({ projectId: p.projectId, floorId: f.id, url, width: d.width, height: d.height }), 'Floor plan saved.');
                        }}
                        onRemove={() => { void go(setFloorPlanAction({ projectId: p.projectId, floorId: f.id, url: null, width: null, height: null }), 'Floor plan removed.'); }}
                      />
                    )}
                    <FloorDetails projectId={p.projectId} floorId={f.id} row={p.officeFloors.get(f.id)} canEdit={p.canEdit} onSaved={p.onSaved} onError={p.onError} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
