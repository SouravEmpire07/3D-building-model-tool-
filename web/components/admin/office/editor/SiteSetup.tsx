'use client';

import { useRef, useState } from 'react';
import FileUpload from '@/components/admin/FileUpload';
import type { Pt } from '@/lib/office/geometry';
import { scaleFromTwoPoints } from '@/lib/office/outline';
import { safeAction } from '@/lib/office/safe-action';
import { imageDims } from '@/lib/image-dims';
import { BUCKETS, projectPath, uniqueName } from '@/lib/storage';
import { sameProportions } from '@/lib/office/editor-rules';
import {
  importSiteImageAction, moveAllAction, replaceSiteImageAction, setGridAction, setScaleAction,
} from '@/server/office/actions/office-editor.actions';
import type { Tool } from '@/lib/office/editor-state';

/**
 * Site step: a blank metric grid or an uploaded site plan, and its scale.
 *
 * Bringing a first plan into a grid compound that already has towers is ONE
 * flow, saved at the end (design D12): upload → two-point scale → the towers
 * keep their metres → Move all lines them up → Save. Until Save, nothing but the
 * uploaded file is stored; Cancel puts the grid back.
 */

export type PendingImport = { url: string; width: number; height: number; mPerPx: number | null };

type Props = {
  projectId: string;
  companyId: string;
  imageUrl: string | null;
  width: number;
  height: number;
  mPerPx: number;
  calibrated: boolean;
  towerCount: number;
  canEdit: boolean;
  tool: Tool;
  scalePoints: Pt[];
  moveOffset: Pt;
  pending: PendingImport | null;
  setPending(p: PendingImport | null): void;
  onTool(t: Tool): void;
  onResetMove(): void;
  onSaved(msg: string): void;
  onError(msg: string): void;
};

const fmt = (n: number, d = 1) => n.toLocaleString('en-IN', { maximumFractionDigits: d });

export default function SiteSetup(p: Props) {
  const [gridW, setGridW] = useState(String(Math.round(p.width * p.mPerPx)));
  const [gridH, setGridH] = useState(String(Math.round(p.height * p.mPerPx)));
  const [metres, setMetres] = useState('');
  const [busy, setBusy] = useState(false);
  const picked = useRef<{ width: number; height: number } | null>(null);
  const importing = p.pending !== null;
  const hasImage = Boolean(p.imageUrl);

  async function go<T>(call: Promise<{ ok: true; data: T } | { ok: false; error: string }>, ok: string) {
    setBusy(true);
    const r = await safeAction(call);
    setBusy(false);
    if (r.ok) p.onSaved(ok); else p.onError(r.error);
    return r.ok;
  }

  async function uploaded(url: string) {
    const dims = picked.current;
    picked.current = null;
    if (!dims) { p.onError('That image could not be measured. Try another file.'); return; }
    if (hasImage && !sameProportions(p.width, p.height, dims.width, dims.height)) {
      p.onError('This image has different proportions from the current site plan, so the outlines cannot follow it. Use an image of the same area.');
      return;
    }
    if (!hasImage && p.towerCount > 0) {
      p.setPending({ url, width: dims.width, height: dims.height, mPerPx: null });
      p.onResetMove();
      p.onTool('scale');
      return;
    }
    await go(replaceSiteImageAction({ projectId: p.projectId, url, width: dims.width, height: dims.height }),
      hasImage ? 'Site plan replaced. Outlines followed it.' : 'Site plan added. Set its scale from two points.');
  }

  async function applyScale() {
    const m = Number(metres);
    let k: number;
    try {
      k = scaleFromTwoPoints(p.scalePoints[0], p.scalePoints[1], m);
    } catch (e) {
      p.onError(e instanceof Error ? e.message : 'Could not read the scale.');
      return;
    }
    if (importing) {
      p.setPending({ ...p.pending!, mPerPx: k });
      p.onTool('moveAll');
      return;
    }
    if (await go(setScaleAction({ projectId: p.projectId, mPerPx: k }), 'Scale set.')) p.onTool('select');
  }

  const scaleReady = p.scalePoints.length === 2;
  const moved = p.moveOffset[0] !== 0 || p.moveOffset[1] !== 0;

  return (
    <div>
      <section className="oe-section">
        <h3 className="pj-h3">Site</h3>
        <p className="pj-micro">
          {hasImage ? 'Site plan image' : 'Blank grid'} · {fmt(p.width * p.mPerPx, 0)} × {fmt(p.height * p.mPerPx, 0)} m
        </p>
        <p className="pj-micro">
          Scale: <span className="pj-num">{fmt(p.mPerPx, 4)}</span> m per pixel
          {!p.calibrated && ' — a guess until you set it from two points'}
        </p>
      </section>

      {p.canEdit && importing && (
        <section className="oe-section">
          <h3 className="pj-h3">Bring in a site plan</h3>
          <ol className="pj-micro flex list-decimal flex-col gap-1 pl-5">
            <li>Uploaded ({p.pending!.width} × {p.pending!.height} px).</li>
            <li>{p.pending!.mPerPx ? `Scale set: ${fmt(p.pending!.mPerPx, 4)} m per pixel.` : 'Click two points a known distance apart, then type the distance.'}</li>
            <li>Drag with Move all until the towers sit on the drawing.</li>
          </ol>
          <div className="oe-row">
            <button
              type="button"
              className="pj-btn"
              disabled={busy || !p.pending!.mPerPx}
              onClick={async () => {
                const pend = p.pending!;
                const ok = await go(importSiteImageAction({
                  projectId: p.projectId, url: pend.url, width: pend.width, height: pend.height,
                  mPerPx: pend.mPerPx!, dx: p.moveOffset[0], dy: p.moveOffset[1],
                }), 'Site plan saved with the towers lined up.');
                if (ok) { p.setPending(null); p.onResetMove(); p.onTool('select'); }
              }}
            >
              Save
            </button>
            <button type="button" className="pj-btn pj-btn-quiet" disabled={busy}
              onClick={() => { p.setPending(null); p.onResetMove(); p.onTool('select'); }}>
              Cancel
            </button>
          </div>
        </section>
      )}

      {p.canEdit && !hasImage && !importing && (
        <section className="oe-section">
          <h3 className="pj-h3">Blank grid</h3>
          <div className="oe-row">
            <label><span className="pj-label">Width (m)</span>
              <input className="pj-field oe-num" inputMode="decimal" value={gridW} onChange={(e) => setGridW(e.target.value)} /></label>
            <label><span className="pj-label">Depth (m)</span>
              <input className="pj-field oe-num" inputMode="decimal" value={gridH} onChange={(e) => setGridH(e.target.value)} /></label>
            <button type="button" className="pj-btn" disabled={busy}
              onClick={() => go(setGridAction({ projectId: p.projectId, widthM: Number(gridW), heightM: Number(gridH) }), 'Grid size saved.')}>
              Save grid
            </button>
          </div>
        </section>
      )}

      {p.canEdit && !importing && (
        <section className="oe-section">
          <FileUpload
            bucket={BUCKETS.sitePlans}
            variant="image"
            label={hasImage ? 'Replace the site plan (same area, any resolution)' : 'Bring in a site plan'}
            hint={hasImage ? `Coordinate space: ${p.width} × ${p.height} px` : 'Its natural pixel size becomes the coordinate space'}
            currentUrl={p.imageUrl}
            disabled={busy}
            // A unique name per upload: the database may still refuse it, and a refused
            // image must never overwrite the plan the outlines are drawn on.
            path={(file) => projectPath(p.companyId, p.projectId, uniqueName(file))}
            onPicked={async (file) => { picked.current = await imageDims(file); }}
            onUploaded={(url) => { void uploaded(url); }}
          />
        </section>
      )}

      {p.canEdit && (
        <section className="oe-section">
          <h3 className="pj-h3">Scale and position</h3>
          <div className="oe-row">
            <button type="button" className="pj-btn pj-btn-sm" onClick={() => p.onTool('scale')}>Set scale from two points</button>
            {!importing && (
              <button type="button" className="pj-btn pj-btn-sm" onClick={() => { p.onResetMove(); p.onTool('moveAll'); }}>Move all outlines</button>
            )}
          </div>
          {p.tool === 'scale' && (
            <div className="oe-row">
              <label><span className="pj-label">Distance between the points (m)</span>
                <input className="pj-field oe-num" inputMode="decimal" value={metres} onChange={(e) => setMetres(e.target.value)} /></label>
              <button type="button" className="pj-btn" disabled={busy || !scaleReady} onClick={() => void applyScale()}>Apply</button>
              {!scaleReady && <span className="pj-micro">Click two points on the pad.</span>}
            </div>
          )}
          {p.tool === 'moveAll' && !importing && (
            <div className="oe-row">
              <span className="pj-micro">Moved {fmt(p.moveOffset[0] * p.mPerPx)} m, {fmt(p.moveOffset[1] * p.mPerPx)} m</span>
              <button type="button" className="pj-btn" disabled={busy || !moved}
                onClick={async () => {
                  const ok = await go(moveAllAction({ projectId: p.projectId, dx: p.moveOffset[0], dy: p.moveOffset[1] }), 'Outlines moved.');
                  if (ok) { p.onResetMove(); p.onTool('select'); }
                }}>
                Save move
              </button>
              <button type="button" className="pj-btn pj-btn-quiet" onClick={() => { p.onResetMove(); p.onTool('select'); }}>Cancel</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
