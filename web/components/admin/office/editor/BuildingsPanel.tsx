'use client';

import { useState } from 'react';
import { safeAction } from '@/lib/office/safe-action';
import {
  createBlockAction, deleteBlockAction, renameBlockAction, reorderBlocksAction,
} from '@/server/office/actions/office-editor.actions';
import type { Block, Building } from '@/types/db';
import type { OfficeBlock } from '@/types/office';
import { BlockDetails } from './LevelDetails';

/**
 * Buildings = named groups of towers (`blocks` + `office_blocks`). Deleting a
 * building never deletes towers: `buildings.block_id` is ON DELETE SET NULL, so
 * its towers simply become ungrouped — the confirm step says so.
 */
export default function BuildingsPanel({
  projectId, companyId, blocks, officeBlocks, towers, canEdit, onSaved, onError,
}: {
  projectId: string;
  companyId: string;
  blocks: Block[];
  officeBlocks: OfficeBlock[];
  towers: Building[];
  canEdit: boolean;
  onSaved(msg: string): void;
  onError(msg: string): void;
}) {
  const [name, setName] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ordered = [...blocks].sort((a, b) => a.display_order - b.display_order);

  async function go(call: Promise<{ ok: boolean; error?: string }>, ok: string) {
    setBusy(true);
    const r = await safeAction(call as Promise<{ ok: true; data: unknown } | { ok: false; error: string }>);
    setBusy(false);
    if (r.ok) onSaved(ok); else onError(r.error);
    return r.ok;
  }

  function move(i: number, d: -1 | 1) {
    const ids = ordered.map((b) => b.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void go(reorderBlocksAction({ projectId, ids }), 'Order saved.');
  }

  return (
    <div>
      {canEdit && (
        <section className="oe-section">
          <h3 className="pj-h3">Add a building</h3>
          <div className="oe-row">
            <label className="flex-1"><span className="pj-label">Name</span>
              <input className="pj-field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Block C" /></label>
            <button type="button" className="pj-btn" disabled={busy || !name.trim()}
              onClick={async () => { if (await go(createBlockAction({ projectId, companyId, name }), 'Building added.')) setName(''); }}>
              Add
            </button>
          </div>
        </section>
      )}

      <section className="oe-section">
        <h3 className="pj-h3">Buildings</h3>
        {ordered.length === 0 && <p className="pj-micro">No buildings yet. Towers can stay ungrouped.</p>}
        <div className="oe-list">
          {ordered.map((b, i) => {
            const count = towers.filter((t) => t.block_id === b.id).length;
            return (
              <div key={b.id}>
                <div className="oe-list-row">
                  {renaming?.id === b.id ? (
                    <>
                      <input className="pj-field flex-1" value={renaming.name} autoFocus
                        onChange={(e) => setRenaming({ id: b.id, name: e.target.value })} />
                      <button type="button" className="pj-btn pj-btn-sm" disabled={busy}
                        onClick={async () => { if (await go(renameBlockAction({ projectId, blockId: b.id, name: renaming.name }), 'Renamed.')) setRenaming(null); }}>
                        Save
                      </button>
                      <button type="button" className="pj-btn pj-btn-sm pj-btn-quiet" onClick={() => setRenaming(null)}>Cancel</button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="pj-link flex-1 text-left font-semibold" onClick={() => setOpen(open === b.id ? null : b.id)}>
                        {b.name}
                      </button>
                      <span className="pj-micro">{count} {count === 1 ? 'tower' : 'towers'}</span>
                      {canEdit && (
                        <>
                          <button type="button" className="pj-icon-btn" aria-label="Move up" disabled={busy || i === 0} onClick={() => move(i, -1)}>↑</button>
                          <button type="button" className="pj-icon-btn" aria-label="Move down" disabled={busy || i === ordered.length - 1} onClick={() => move(i, 1)}>↓</button>
                          <button type="button" className="pj-btn pj-btn-sm pj-btn-quiet" onClick={() => setRenaming({ id: b.id, name: b.name })}>Rename</button>
                          {confirm === b.id ? (
                            <button type="button" className="pj-btn pj-btn-sm pj-btn-danger" disabled={busy}
                              onClick={async () => { if (await go(deleteBlockAction({ projectId, blockId: b.id }), 'Building deleted; its towers are ungrouped.')) setConfirm(null); }}>
                              Delete — towers stay, ungrouped
                            </button>
                          ) : (
                            <button type="button" className="pj-btn pj-btn-sm pj-btn-quiet" onClick={() => setConfirm(b.id)}>Delete</button>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
                {open === b.id && (
                  <div className="py-3">
                    <BlockDetails projectId={projectId} blockId={b.id} row={officeBlocks.find((o) => o.block_id === b.id)}
                      canEdit={canEdit} onSaved={onSaved} onError={onError} />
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
