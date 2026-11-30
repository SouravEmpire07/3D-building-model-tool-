'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { bbox, polygonArea, type Pt } from '@/lib/office/geometry';
import { OFFICE_STATUS_COLOR } from '@/lib/office/status';
import { statusAdvice, type Advice } from '@/lib/office/status-advice';
import { outlineToPlan, unitNumberPart } from '@/lib/office/units';
import { safeAction } from '@/lib/office/safe-action';
import { updateUnitShapeAction } from '@/server/office/actions/office-units.actions';
import { closedOutline, initialEditor, reduce, type Tool } from '@/lib/office/editor-state';
import { growSpace, parsePreset, tapSelection, type PresetText, unitsTowerOnOpen, presetRing } from '@/lib/office/editor-rules';
import type { Unit } from '@/types/db';
import type { OfficeLease, OfficeLeaseDocument, OfficeModel } from '@/types/office';
import LeasePanel from './LeasePanel';
import UnitEditor from './UnitEditor';
import UnitsPanel from './UnitsPanel';
import BuildingsPanel from './BuildingsPanel';
import OfficeFloorList from './OfficeFloorList';
import ShapePad, { type PadOutline } from './ShapePad';
import SiteSetup, { type PendingImport } from './SiteSetup';
import Toolbar from './Toolbar';
import TowerPanel, { DEFAULT_PRESET } from './TowerPanel';
import './editor.css';

/**
 * The managed-office editor workspace (Phase 3, design D1): one pad that always
 * shows the whole compound, tools above it, forms in a side panel (Site,
 * Buildings, Tower, Floors). The outline being drawn or edited (`editing`, site
 * pixels) lives here so the pad can draw it; every save goes through a server
 * action and then refreshes the server-loaded model, so the pad always shows
 * what the database holds.
 */

type Tab = 'site' | 'buildings' | 'tower' | 'floors' | 'units';
type Msg = { text: string; ok: boolean } | null;

const HINTS: Partial<Record<Tool, string>> = {
  select: 'Click a tower to select it. Drag empty space to pan; scroll to zoom. Editing: drag corners, click an edge to add one, Delete removes the chosen corner.',
  trace: 'Click corners. Click the first corner or press Enter to close; Backspace undoes; Escape cancels.',
  scale: 'Click two points a known distance apart, then type the distance in the panel.',
  moveAll: 'Drag anywhere to move every outline together.',
  rectangle: 'Click where the rectangle should go.',
  lshape: 'Click where the L-shape should go.',
};

export default function OfficeEditor({
  model, canEdit, canSetStatus, leases, documents, today,
}: {
  model: OfficeModel;
  canEdit: boolean;
  /** Viewers and up may change a unit's status (the database guard allows status only). */
  canSetStatus: boolean;
  /** Editors only; null for viewers (they never get leases). */
  leases: OfficeLease[] | null;
  documents: OfficeLeaseDocument[] | null;
  today: string;
}) {
  const router = useRouter();
  const { project, office } = model;
  const k = Number(office.site_m_per_px) || 1;

  const [editor, dispatch] = useReducer(reduce, undefined, initialEditor);
  const [tab, setTab] = useState<Tab>('site');
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Pt[] | null>(null);
  const [drawFloors, setDrawFloors] = useState(false);
  const [preset, setPreset] = useState<PresetText>(DEFAULT_PRESET);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [moveOffset, setMoveOffset] = useState<Pt>([0, 0]);
  const [unitsTower, setUnitsTower] = useState<string | null>(null);
  const [unitsFloor, setUnitsFloor] = useState<string | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null);

  const towers = useMemo(
    () => model.buildings.filter((b) => Array.isArray(b.footprint) && b.footprint.length >= 3),
    [model.buildings],
  );
  const tower = towers.find((t) => t.id === selected) ?? null;
  const towerFloors = useMemo(() => model.floors.filter((f) => f.building_id === selected), [model.floors, selected]);
  const officeFloors = useMemo(() => new Map(model.officeFloors.map((o) => [o.floor_id, o])), [model.officeFloors]);
  const unitsOn = useMemo(() => {
    const m = new Map<string, number>();
    for (const u of model.units) if (u.floor_id) m.set(u.floor_id, (m.get(u.floor_id) ?? 0) + 1);
    return m;
  }, [model.units]);

  // A closed trace becomes the outline being edited; the tool goes back to select.
  const traced = closedOutline(editor);
  useEffect(() => {
    if (!traced) return;
    setEditing(traced);
    dispatch({ type: 'tool', tool: 'select' });
  }, [traced]);

  // Moving away from a tower or tab drops an unsaved outline.
  useEffect(() => { setEditing(null); setDrawFloors(false); }, [selected, tab, selectedUnit, unitsFloor]);

  // ── Units tab (Phase 4): the chosen floor's plan, its units and their leases ──
  const officeUnits = useMemo(() => new Map(model.officeUnits.map((o) => [o.unit_id, o])), [model.officeUnits]);
  const codeOf = useMemo(() => new Map(model.officeBuildings.map((o) => [o.building_id, o.code])), [model.officeBuildings]);
  const leasesByUnit = useMemo(() => {
    const m = new Map<string, OfficeLease[]>();
    for (const l of leases ?? []) m.set(l.unit_id, [...(m.get(l.unit_id) ?? []), l]);
    return m;
  }, [leases]);
  const adviceFor = (u: Unit): Advice => {
    const o = officeUnits.get(u.id);
    return leases && o ? statusAdvice(o.office_status, o.seat_capacity, leasesByUnit.get(u.id) ?? [], today) : null;
  };
  const mismatch = useMemo(() => {
    if (!leases) return null;
    const byFloor = new Map<string, number>();
    const byTower = new Map<string, number>();
    let total = 0;
    for (const u of model.units) {
      const o = officeUnits.get(u.id);
      if (!o || !statusAdvice(o.office_status, o.seat_capacity, leasesByUnit.get(u.id) ?? [], today)?.mismatch) continue;
      total++;
      if (u.floor_id) byFloor.set(u.floor_id, (byFloor.get(u.floor_id) ?? 0) + 1);
      if (u.building_id) byTower.set(u.building_id, (byTower.get(u.building_id) ?? 0) + 1);
    }
    return { byFloor, byTower, total };
  }, [leases, model.units, officeUnits, leasesByUnit, today]);

  const plan = useMemo(() => {
    const f = model.floors.find((x) => x.id === unitsFloor);
    const b = f && model.buildings.find((x) => x.id === f.building_id);
    if (!f || !b || !Array.isArray(b.footprint) || b.footprint.length < 3) return null;
    const ring = (Array.isArray(f.outline) && f.outline.length >= 3 ? f.outline : b.footprint) as Pt[];
    const bb = bbox(ring);
    const w = f.plan_width ?? Math.max(1, Math.ceil((bb.x1 - bb.x0) * k * 10));
    const h = f.plan_height ?? Math.max(1, Math.ceil((bb.y1 - bb.y0) * k * 10));
    return {
      floor: f, w, h, ring: outlineToPlan(ring, w, h),
      mx: ((bb.x1 - bb.x0) * k) / w, my: ((bb.y1 - bb.y0) * k) / h,
    };
  }, [model.floors, model.buildings, unitsFloor, k]);
  const shapeOf = useMemo(() => {
    const m = new Map<string, Pt[]>();
    for (const s of model.shapes) if (s.floor_id && (s.is_primary || !m.has(s.unit_id))) m.set(s.unit_id, s.polygon as Pt[]);
    return m;
  }, [model.shapes]);
  const floorUnits = useMemo(() => model.units.filter((u) => u.floor_id === unitsFloor), [model.units, unitsFloor]);
  const unit = floorUnits.find((u) => u.id === selectedUnit) ?? null;
  const inUnits = tab === 'units' && !!plan;

  // Without a saved site size the pad's space follows the towers, but it only
  // ever grows: otherwise each save would refit the pad and lose the zoom.
  const grown = useRef<{ w: number; h: number } | null>(null);
  const space = useMemo(() => {
    if (inUnits && plan) return { w: plan.w, h: plan.h };
    if (pending) return { w: pending.width, h: pending.height };
    if (project.site_plan_width && project.site_plan_height) return { w: project.site_plan_width, h: project.site_plan_height };
    let next = { w: Math.round(300 / k), h: Math.round(200 / k) };
    if (towers.length > 0) {
      const b = bbox(towers.flatMap((t) => t.footprint as Pt[]));
      next = { w: Math.ceil(b.x1 + 40 / k), h: Math.ceil(b.y1 + 40 / k) };
    }
    grown.current = growSpace(grown.current, next);
    return grown.current;
  }, [inUnits, plan, pending, project.site_plan_width, project.site_plan_height, towers, k]);

  const show = (ring: Pt[]): Pt[] => {
    if (pending) {
      const f = k / (pending.mPerPx ?? k);
      return ring.map(([x, y]) => [x * f + moveOffset[0], y * f + moveOffset[1]]);
    }
    if (editor.tool === 'moveAll') return ring.map(([x, y]) => [x + moveOffset[0], y + moveOffset[1]]);
    return ring;
  };

  // The tower whose base outline is being edited is drawn as `editing`, not twice.
  const editingBase = tab === 'tower' && !!editing && !!tower;
  const outlines: PadOutline[] = towers
    .filter((b) => !(editingBase && b.id === selected))
    .map((b) => ({ id: b.id, name: b.name, ring: show(b.footprint as Pt[]), selected: b.id === selected }));
  if (tab === 'floors' && drawFloors && tower) {
    outlines.push({ id: `ghost-${tower.id}`, name: tower.name, ring: tower.footprint as Pt[], selected: false, ghost: true });
  }
  // Floors with their own outline (a podium wider than the base, a setback
  // above it) show dashed, so the pad tells the truth about every tower.
  if (!pending && editor.tool !== 'moveAll') {
    const seen = new Set<string>();
    for (const f of model.floors) {
      if (!Array.isArray(f.outline) || f.outline.length < 3) continue;
      const key = `${f.building_id}:${JSON.stringify(f.outline)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      outlines.push({ id: `own-${f.id}`, name: '', ring: f.outline as Pt[], selected: false, ghost: true });
    }
  }

  const drawing = canEdit && ((tab === 'tower' && (creating || !!tower)) || (tab === 'floors' && drawFloors) || inUnits);
  const enabled = new Set<Tool>(
    !canEdit ? ['select'] : drawing ? ['select', 'rectangle', 'lshape', 'trace'] : tab === 'site' ? ['select', 'moveAll', 'scale'] : ['select'],
  );
  const setTool = (t: Tool) => {
    // On the Units tab a drawing tool always starts a NEW unit: drop the selection
    // first, or the placed shape would be taken as a reshape of the selected unit.
    if (tab === 'units' && (t === 'rectangle' || t === 'lshape' || t === 'trace')) setSelectedUnit(null);
    dispatch({ type: 'tool', tool: t });
  };
  // A tool that is not allowed here (after a tab change, say) falls back to Select.
  const allowedKey = [...enabled].join(',');
  useEffect(() => { dispatch({ type: 'restrict', allowed: allowedKey.split(',') as Tool[] }); }, [allowedKey]);

  function saved(text: string, selectId?: string | null) {
    setMsg({ text, ok: true });
    // A placing or tracing tool left on after a save would turn the next pad
    // click into a new shape; every save ends back on Select.
    dispatch({ type: 'tool', tool: 'select' });
    if (selectId !== undefined) { setSelected(selectId); setCreating(false); }
    router.refresh();
  }
  const failed = (text: string) => setMsg({ text, ok: false });

  function select(hit: string | null) {
    // While a site plan is being brought in, nothing else may change (design D12).
    if (pending) return;
    if (tab === 'units') {
      const id = tapSelection({ editing: !!editing, hit, selected: selectedUnit });
      if (id !== 'keep') setSelectedUnit(id);
      return;
    }
    const id = tapSelection({ editing: !!editing || (creating && hit === null), hit, selected });
    if (id === 'keep') return;
    setSelected(id);
    setCreating(false);
    if (id && (tab === 'site' || tab === 'buildings')) setTab('tower');
  }

  const tabs: { id: Tab; label: string; disabled?: boolean }[] = [
    { id: 'site', label: 'Site' },
    { id: 'buildings', label: 'Buildings', disabled: !!pending },
    { id: 'tower', label: 'Tower', disabled: !!pending },
    { id: 'floors', label: 'Floors', disabled: !tower || !!pending },
    { id: 'units', label: 'Units', disabled: !!pending },
  ];

  return (
    <div className="pj-page oe-root">
      <header className="oe-head">
        <Link href={`/admin/projects/${project.id}`} className="pj-btn pj-btn-quiet -ml-1.5">
          <span aria-hidden>←</span> {project.name}
        </Link>
        <span className="pj-micro">Editor · {towers.length} towers{canEdit ? '' : ' · View only'}</span>
        <Link href={`/admin/projects/${project.id}/office`} className="pj-btn pj-btn-sm" target="_blank" rel="noopener">
          Open 3D view
        </Link>
      </header>

      {canEdit ? <Toolbar tool={editor.tool} enabled={enabled} onTool={setTool} /> : <div />}

      <div className="oe-body">
        <ShapePad
          width={space.w}
          height={space.h}
          imageUrl={inUnits ? plan!.floor.plan_image_url : pending?.url ?? project.site_plan_image_url}
          mPerPx={inUnits ? plan!.mx : pending?.mPerPx ?? k}
          mPerPxY={inUnits ? plan!.my : undefined}
          outlines={inUnits ? [
            { id: 'floor-ring', name: '', ring: plan!.ring, selected: false, ghost: true },
            ...floorUnits.filter((u) => shapeOf.has(u.id) && !(editing && u.id === selectedUnit)).map((u) => ({
              id: u.id, name: u.identifier, ring: shapeOf.get(u.id)!, selected: u.id === selectedUnit,
              fill: OFFICE_STATUS_COLOR[officeUnits.get(u.id)?.office_status ?? 'available'],
            })),
          ] : outlines}
          editing={editing}
          state={editor}
          readOnly={!canEdit}
          hint={HINTS[editor.tool]}
          onEvent={dispatch}
          onSelect={select}
          onEditingChange={setEditing}
          onPlace={(at) => {
            const p = parsePreset(preset);
            if (typeof p === 'string') { failed(p); return; }
            // A floor plan is stretched to its outline: different scales across and down.
            setEditing(inUnits ? presetRing(p, at, plan!.mx, plan!.my) : presetRing(p, at, k));
          }}
          onMoveBy={(dx, dy) => setMoveOffset(([x, y]) => [x + dx, y + dy])}
        />

        <aside className="oe-panel">
          {/* Tabs and the last result stay pinned: a long form (unit details, leases) scrolls under them, and a
              refusal shown only at the top of the panel was invisible from the Save button at the bottom. */}
          <div className="oe-panel-head">
            <div className="oe-tabs" role="tablist">
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" className="oe-tab" aria-selected={tab === t.id}
                  disabled={t.disabled}
                  onClick={() => {
                    setTab(t.id);
                    // Open Units on the tower you were just working on, not on an empty picker.
                    if (t.id === 'units') setUnitsTower((cur) => unitsTowerOnOpen(cur, selected, towers.map((x) => x.id)));
                  }}>
                  {t.label}
                </button>
              ))}
            </div>
            {msg && <p role="status" className={`oe-msg px-4 py-2 ${msg.ok ? 'oe-msg-ok' : 'pj-alert-t'}`}>{msg.text}</p>}
          </div>

          {tab === 'site' && (
            <SiteSetup
              projectId={project.id}
              companyId={project.company_id}
              imageUrl={project.site_plan_image_url}
              width={space.w}
              height={space.h}
              mPerPx={k}
              calibrated={office.site_scale_calibrated}
              towerCount={towers.length}
              canEdit={canEdit}
              tool={editor.tool}
              scalePoints={editor.scalePoints}
              moveOffset={moveOffset}
              pending={pending}
              setPending={setPending}
              onTool={setTool}
              onResetMove={() => setMoveOffset([0, 0])}
              onSaved={saved}
              onError={failed}
            />
          )}

          {tab === 'buildings' && (
            <BuildingsPanel
              projectId={project.id}
              companyId={project.company_id}
              blocks={model.blocks}
              officeBlocks={model.officeBlocks}
              towers={model.buildings}
              canEdit={canEdit}
              onSaved={saved}
              onError={failed}
            />
          )}

          {tab === 'tower' && (
            <>
              {canEdit && (
                <div className="oe-section">
                  <div className="oe-row">
                    <button type="button" className="pj-btn pj-btn-sm" aria-pressed={creating}
                      onClick={() => { setSelected(null); setCreating(true); setEditing(null); setTool('rectangle'); }}>
                      New tower
                    </button>
                    {!tower && !creating && <span className="pj-micro">Or click a tower on the pad.</span>}
                  </div>
                </div>
              )}
              {(tower || creating) ? (
                <TowerPanel
                  key={tower?.id ?? 'new'}
                  projectId={project.id}
                  mPerPx={k}
                  blocks={model.blocks}
                  tower={tower}
                  floors={towerFloors}
                  details={model.officeBuildings.find((o) => o.building_id === tower?.id)}
                  editing={editing}
                  canEdit={canEdit}
                  tool={editor.tool}
                  preset={preset}
                  setPreset={setPreset}
                  onTool={setTool}
                  onStartEdit={(ring) => { setEditing(ring); setTool('select'); }}
                  onClearEditing={() => setEditing(null)}
                  onSaved={saved}
                  onError={failed}
                />
              ) : (
                !canEdit && <p className="pj-micro px-4 py-3">Click a tower on the pad.</p>
              )}
            </>
          )}

          {tab === 'units' && (
            <>
              <UnitsPanel
                projectId={project.id}
                towers={towers}
                towerId={unitsTower}
                setTowerId={(id) => { setUnitsTower(id); setUnitsFloor(null); setSelectedUnit(null); }}
                floors={model.floors.filter((f) => f.building_id === unitsTower)}
                floorId={unitsFloor}
                setFloorId={(id) => { setUnitsFloor(id); setSelectedUnit(null); }}
                code={unitsTower ? codeOf.get(unitsTower) ?? null : null}
                level={plan?.floor.level ?? null}
                planRing={plan?.ring ?? null}
                units={floorUnits}
                officeUnits={officeUnits}
                selectedUnit={selectedUnit}
                setSelectedUnit={setSelectedUnit}
                editing={editing}
                canEdit={canEdit}
                tool={editor.tool}
                onTool={setTool}
                preset={preset}
                setPreset={setPreset}
                mismatchByFloor={mismatch?.byFloor ?? new Map()}
                mismatchByTower={mismatch?.byTower ?? new Map()}
                mismatchTotal={mismatch ? mismatch.total : null}
                adviceFor={adviceFor}
                onClearEditing={() => setEditing(null)}
                onSaved={(text, id) => { setMsg({ text, ok: true }); setTool('select'); if (id !== undefined) setSelectedUnit(id); router.refresh(); }}
                onError={failed}
              />
              {unit && plan && (
                <UnitEditor
                  key={`${unit.id}:${unit.updated_at}`}
                  projectId={project.id}
                  unit={unit}
                  office={officeUnits.get(unit.id)}
                  nn={unitNumberPart(unit.number, (unitsTower && codeOf.get(unitsTower)) || '', plan.floor.level)}
                  drawnAreaSqft={polygonArea(shapeOf.get(unit.id) ?? []) * plan.mx * plan.my * 10.7639}
                  shapeEdited={!!editing}
                  advice={adviceFor(unit)}
                  canEdit={canEdit}
                  canSetStatus={canSetStatus}
                  onStartEdit={() => { const s = shapeOf.get(unit.id); if (s) { setEditing(s); setTool('select'); } }}
                  onSaveShape={async () => {
                    if (!editing) return;
                    const r = await safeAction(updateUnitShapeAction({ projectId: project.id, unitId: unit.id, polygon: editing }));
                    if (r.ok) { setEditing(null); saved('Shape saved.'); } else failed(r.error);
                  }}
                  onSaved={(text, deleted) => { if (deleted) setSelectedUnit(null); saved(text); }}
                  onError={failed}
                />
              )}
              {unit && leases && documents && (
                <LeasePanel
                  key={unit.id}
                  projectId={project.id}
                  unitId={unit.id}
                  seatCapacity={officeUnits.get(unit.id)?.seat_capacity ?? null}
                  leases={leasesByUnit.get(unit.id) ?? []}
                  documents={documents}
                  today={today}
                  onSaved={saved}
                  onError={failed}
                />
              )}
            </>
          )}

          {tab === 'floors' && tower && (
            <OfficeFloorList
              key={tower.id}
              projectId={project.id}
              companyId={project.company_id}
              tower={tower}
              floors={towerFloors}
              officeFloors={officeFloors}
              unitsOn={unitsOn}
              editing={editing}
              canEdit={canEdit}
              tool={editor.tool}
              preset={preset}
              setPreset={setPreset}
              onTool={setTool}
              onStartEdit={(ring) => { setEditing(ring); setTool('select'); }}
              onClearEditing={() => setEditing(null)}
              onDrawMode={setDrawFloors}
              onSaved={saved}
              onError={failed}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
