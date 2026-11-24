'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useReducer, useState } from 'react';
import { bbox, type Pt } from '@/lib/office/geometry';
import { initialEditor, reduce, type Tool } from '@/lib/office/editor-state';
import type { OfficeModel } from '@/types/office';
import ShapePad, { type PadOutline } from './ShapePad';
import SiteSetup, { type PendingImport } from './SiteSetup';
import Toolbar from './Toolbar';
import './editor.css';

/**
 * The managed-office editor workspace (Phase 3, design D1): one pad that always
 * shows the whole compound, tools above it, forms in a side panel. Every save
 * goes through a server action and then refreshes the server-loaded model, so
 * the pad always shows what the database holds.
 */

type Tab = 'site';
type Msg = { text: string; ok: boolean } | null;

const HINTS: Partial<Record<Tool, string>> = {
  select: 'Click a tower to select it. Drag empty space to pan; scroll to zoom.',
  trace: 'Click corners. Click the first corner or press Enter to close; Backspace undoes; Escape cancels.',
  scale: 'Click two points a known distance apart, then type the distance in the panel.',
  moveAll: 'Drag anywhere to move every outline together.',
  rectangle: 'Click where the rectangle should go.',
  lshape: 'Click where the L-shape should go.',
};

export default function OfficeEditor({ model, canEdit }: { model: OfficeModel; canEdit: boolean }) {
  const router = useRouter();
  const { project, office } = model;
  const k = Number(office.site_m_per_px) || 1;

  const [editor, dispatch] = useReducer(reduce, undefined, initialEditor);
  const [tab, setTab] = useState<Tab>('site');
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [moveOffset, setMoveOffset] = useState<Pt>([0, 0]);

  const towers = useMemo(
    () => model.buildings.filter((b) => Array.isArray(b.footprint) && b.footprint.length >= 3),
    [model.buildings],
  );

  // The pad's pixel space: the pending image, the site plan / grid, or (for a
  // compound with neither) the towers' extent plus a margin.
  const space = useMemo(() => {
    if (pending) return { w: pending.width, h: pending.height };
    if (project.site_plan_width && project.site_plan_height) return { w: project.site_plan_width, h: project.site_plan_height };
    if (towers.length === 0) return { w: Math.round(300 / k), h: Math.round(200 / k) };
    const b = bbox(towers.flatMap((t) => t.footprint as Pt[]));
    return { w: Math.ceil(b.x1 + 40 / k), h: Math.ceil(b.y1 + 40 / k) };
  }, [pending, project.site_plan_width, project.site_plan_height, towers, k]);

  // What the pad shows for each tower while a site change is being previewed.
  const show = (ring: Pt[]): Pt[] => {
    if (pending) {
      const f = k / (pending.mPerPx ?? k);
      return ring.map(([x, y]) => [x * f + moveOffset[0], y * f + moveOffset[1]]);
    }
    if (editor.tool === 'moveAll') return ring.map(([x, y]) => [x + moveOffset[0], y + moveOffset[1]]);
    return ring;
  };

  const outlines: PadOutline[] = towers.map((b) => ({
    id: b.id, name: b.name, ring: show(b.footprint as Pt[]), selected: b.id === selected,
  }));

  const enabled = new Set<Tool>(canEdit ? ['select', 'moveAll', 'scale'] : ['select']);
  const setTool = (t: Tool) => dispatch({ type: 'tool', tool: t });

  function saved(text: string) {
    setMsg({ text, ok: true });
    router.refresh();
  }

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
          imageUrl={pending?.url ?? project.site_plan_image_url}
          mPerPx={pending?.mPerPx ?? k}
          outlines={outlines}
          editing={null}
          state={editor}
          readOnly={!canEdit}
          hint={HINTS[editor.tool]}
          onEvent={dispatch}
          onSelect={setSelected}
          onEditingChange={() => {}}
          onPlace={() => {}}
          onMoveBy={(dx, dy) => setMoveOffset(([x, y]) => [x + dx, y + dy])}
        />

        <aside className="oe-panel">
          <div className="oe-tabs" role="tablist">
            <button type="button" role="tab" className="oe-tab" aria-selected={tab === 'site'} onClick={() => setTab('site')}>Site</button>
          </div>
          {msg && (
            <p role="status" className={`oe-msg px-4 pt-3 ${msg.ok ? 'oe-msg-ok' : 'pj-alert-t'}`}>{msg.text}</p>
          )}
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
              onError={(text) => setMsg({ text, ok: false })}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
