'use client';

import { useState } from 'react';
import { polygonArea, type Pt } from '@/lib/office/geometry';
import { lShape, rectangle, toMetres, toPx } from '@/lib/office/outline';
import { safeAction } from '@/lib/office/safe-action';
import type { Tool } from '@/lib/office/editor-state';
import {
  createTowerAction, deleteTowerAction, setFloorCountAction, updateTowerAction,
} from '@/server/office/actions/office-editor.actions';
import { setTowerCodeAction } from '@/server/office/actions/office-units.actions';
import type { Block, Building, Floor } from '@/types/db';
import type { OfficeBuilding } from '@/types/office';
import type { Preset, PresetText } from '@/lib/office/editor-rules';
import { TowerDetails } from './LevelDetails';

/**
 * A tower: its base outline (preset, trace or corner edits on the pad), name,
 * building, kind (office tower or amenity — design D15), floor counts and
 * default floor height. The outline being edited lives in the workspace
 * (`editing`, site pixels) so the pad can draw it.
 */

export type { Preset, PresetText };
/** Typed as text so 12.5 or −15 can be entered; parsed (parsePreset) when the shape is placed. */
export const DEFAULT_PRESET: PresetText = { shape: 'rect', w: '20', d: '30', armW: '8', armD: '10', angle: '0' };

/** The preset in site pixels, centred on the clicked site point. */
export function presetRing(p: Preset, atPx: Pt, mPerPx: number): Pt[] {
  const at: Pt = [atPx[0] * mPerPx, atPx[1] * mPerPx];
  const m = p.shape === 'rect' ? rectangle(p.w, p.d, p.angle, at) : lShape(p.w, p.d, p.armW, p.armD, p.angle, at);
  return toPx(m, mPerPx);
}

export function PresetFields({ preset, onChange }: { preset: PresetText; onChange(p: PresetText): void }) {
  const field = (key: keyof Omit<PresetText, 'shape'>, label: string) => (
    <label key={key}><span className="pj-label">{label}</span>
      <input className="pj-field oe-num" inputMode="decimal" value={preset[key]}
        onChange={(e) => onChange({ ...preset, [key]: e.target.value })} /></label>
  );
  return (
    <div className="oe-row">
      {field('w', 'Width (m)')}
      {field('d', 'Depth (m)')}
      {preset.shape === 'l' && field('armW', 'Arm width (m)')}
      {preset.shape === 'l' && field('armD', 'Foot depth (m)')}
      {field('angle', 'Angle (°)')}
    </div>
  );
}

export function OutlineTools({ tool, onTool, preset, setPreset }: {
  tool: Tool; onTool(t: Tool): void; preset: PresetText; setPreset(p: PresetText): void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="oe-row">
        <button type="button" className="pj-btn pj-btn-sm oe-tool" aria-pressed={tool === 'rectangle'}
          onClick={() => { setPreset({ ...preset, shape: 'rect' }); onTool('rectangle'); }}>Rectangle</button>
        <button type="button" className="pj-btn pj-btn-sm oe-tool" aria-pressed={tool === 'lshape'}
          onClick={() => { setPreset({ ...preset, shape: 'l' }); onTool('lshape'); }}>L-shape</button>
        <button type="button" className="pj-btn pj-btn-sm oe-tool" aria-pressed={tool === 'trace'}
          onClick={() => onTool('trace')}>Trace</button>
      </div>
      {(tool === 'rectangle' || tool === 'lshape') && <PresetFields preset={preset} onChange={setPreset} />}
    </div>
  );
}

type Props = {
  projectId: string;
  mPerPx: number;
  blocks: Block[];
  tower: Building | null;
  floors: Floor[];
  details: OfficeBuilding | undefined;
  editing: Pt[] | null;
  canEdit: boolean;
  tool: Tool;
  preset: PresetText;
  setPreset(p: PresetText): void;
  onTool(t: Tool): void;
  onStartEdit(ring: Pt[]): void;
  onClearEditing(): void;
  onSaved(msg: string, selectId?: string | null): void;
  onError(msg: string): void;
};

export default function TowerPanel(p: Props) {
  const t = p.tower;
  const levels = p.floors.map((f) => f.level);
  const [name, setName] = useState(t?.name ?? '');
  const [blockId, setBlockId] = useState<string>(t?.block_id ?? '');
  const [kind, setKind] = useState<'tower' | 'amenity'>(t?.kind === 'amenity' ? 'amenity' : 'tower');
  const [height, setHeight] = useState(String(t?.floor_height_m ?? 4));
  const [basements, setBasements] = useState(String(t ? levels.filter((l) => l < 0).length : 0));
  const [above, setAbove] = useState(String(t ? Math.max(0, ...levels.filter((l) => l >= 0).map((l) => l + 1)) : 8));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(p.details?.code ?? '');

  const outline = p.editing ?? ((t?.footprint as Pt[] | null) ?? null);
  const area = outline ? polygonArea(toMetres(outline, p.mPerPx)) : 0;

  async function go<T>(call: Promise<{ ok: true; data: T } | { ok: false; error: string }>) {
    setBusy(true);
    const r = await safeAction(call);
    setBusy(false);
    if (!r.ok) p.onError(r.error);
    return r;
  }

  async function save() {
    if (!outline) { p.onError('Draw the outline first: Rectangle, L-shape or Trace.'); return; }
    const common = {
      projectId: p.projectId, blockId: blockId || null, name, kind, footprint: outline, floorHeightM: Number(height),
    };
    if (!t) {
      const r = await go(createTowerAction({ ...common, basements: Number(basements), above: Number(above) }));
      if (r.ok) { p.onClearEditing(); p.onSaved('Tower added.', r.data.id); }
      return;
    }
    const r = await go(updateTowerAction({ ...common, buildingId: t.id }));
    if (r.ok) { p.onClearEditing(); p.onSaved('Tower saved.'); }
  }

  return (
    <div>
      <section className="oe-section">
        <h3 className="pj-h3">{t ? t.name : 'New tower'}</h3>
        {p.canEdit && (
          <>
            <span className="pj-label">Base outline</span>
            {t && !p.editing && (
              <div><button type="button" className="pj-btn pj-btn-sm" onClick={() => p.onStartEdit(t.footprint as Pt[])}>Edit corners on the pad</button></div>
            )}
            <OutlineTools tool={p.tool} onTool={p.onTool} preset={p.preset} setPreset={p.setPreset} />
          </>
        )}
        <p className="pj-micro">
          {outline ? <>Base outline: <span className="pj-num">{Math.round(area).toLocaleString('en-IN')}</span> m²</> : 'No outline yet.'}
        </p>

        <div className="oe-row">
          <label className="flex-1"><span className="pj-label">Name</span>
            <input className="pj-field" disabled={!p.canEdit} value={name} onChange={(e) => setName(e.target.value)} /></label>
        </div>
        <div className="oe-row">
          <label><span className="pj-label">Building</span>
            <select className="pj-field" disabled={!p.canEdit} value={blockId} onChange={(e) => setBlockId(e.target.value)}>
              <option value="">Not grouped</option>
              {p.blocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select></label>
          <label><span className="pj-label">Kind</span>
            <select className="pj-field" disabled={!p.canEdit} value={kind} onChange={(e) => setKind(e.target.value as 'tower' | 'amenity')}>
              <option value="tower">Office tower</option>
              <option value="amenity">Amenity (no lettable floors)</option>
            </select></label>
        </div>
        <div className="oe-row">
          <label><span className="pj-label">Floor height (m)</span>
            <input className="pj-field oe-num" inputMode="decimal" disabled={!p.canEdit} value={height} onChange={(e) => setHeight(e.target.value)} /></label>
          {!t && (
            <>
              <label><span className="pj-label">Basements</span>
                <input className="pj-field oe-num" inputMode="numeric" value={basements} onChange={(e) => setBasements(e.target.value)} /></label>
              <label><span className="pj-label">Floors above ground</span>
                <input className="pj-field oe-num" inputMode="numeric" value={above} onChange={(e) => setAbove(e.target.value)} /></label>
            </>
          )}
        </div>
        {p.canEdit && (
          <div className="oe-row">
            <button type="button" className="pj-btn" disabled={busy} onClick={() => void save()}>{t ? 'Save tower' : 'Add tower'}</button>
            {p.editing && (
              <button type="button" className="pj-btn pj-btn-quiet" disabled={busy} onClick={p.onClearEditing}>Discard outline changes</button>
            )}
          </div>
        )}
      </section>

      {t && (
        <section className="oe-section">
          <h3 className="pj-h3">Code</h3>
          <p className="pj-micro">Units are named CODE-FFNN, so floor 3, unit 01 of C4 is C4-0301. Changing the code renames this tower&apos;s units.</p>
          <div className="oe-row">
            <label><span className="pj-label">Code</span>
              <input className="pj-field oe-num" disabled={!p.canEdit} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /></label>
            {p.canEdit && (
              <button type="button" className="pj-btn" disabled={busy || !code.trim() || code === (p.details?.code ?? '')}
                onClick={async () => {
                  const r = await go(setTowerCodeAction({ projectId: p.projectId, buildingId: t.id, code }));
                  if (r.ok) p.onSaved('Code saved.');
                }}>
                Save code
              </button>
            )}
          </div>
        </section>
      )}

      {t && (
        <section className="oe-section">
          <h3 className="pj-h3">Floors</h3>
          <div className="oe-row">
            <label><span className="pj-label">Basements</span>
              <input className="pj-field oe-num" inputMode="numeric" disabled={!p.canEdit} value={basements} onChange={(e) => setBasements(e.target.value)} /></label>
            <label><span className="pj-label">Floors above ground</span>
              <input className="pj-field oe-num" inputMode="numeric" disabled={!p.canEdit} value={above} onChange={(e) => setAbove(e.target.value)} /></label>
            {p.canEdit && (
              <button type="button" className="pj-btn" disabled={busy}
                onClick={async () => {
                  const r = await go(setFloorCountAction({ projectId: p.projectId, buildingId: t.id, basements: Number(basements), above: Number(above) }));
                  if (r.ok) p.onSaved('Floor count saved.');
                }}>
                Save floor count
              </button>
            )}
          </div>
          <p className="pj-micro">Removing floors that have units is refused.</p>
        </section>
      )}

      {t && (
        <section className="oe-section">
          <TowerDetails projectId={p.projectId} buildingId={t.id} row={p.details} canEdit={p.canEdit} onSaved={p.onSaved} onError={p.onError} />
        </section>
      )}

      {t && p.canEdit && (
        <section className="oe-section">
          {confirm ? (
            <div className="oe-row">
              <button type="button" className="pj-btn pj-btn-danger" disabled={busy}
                onClick={async () => {
                  const r = await go(deleteTowerAction({ projectId: p.projectId, buildingId: t.id }));
                  if (r.ok) p.onSaved('Tower deleted.', null);
                  else setConfirm(false); // a refused delete must not leave the red button armed
                }}>
                Delete {t.name} and its floors
              </button>
              <button type="button" className="pj-btn pj-btn-quiet" onClick={() => setConfirm(false)}>Keep it</button>
            </div>
          ) : (
            <div><button type="button" className="pj-btn pj-btn-quiet" onClick={() => setConfirm(true)}>Delete tower…</button></div>
          )}
        </section>
      )}
    </div>
  );
}
