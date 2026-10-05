'use client';

import { useMemo } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';
import Confirm from './Confirm';
import type { Mutator } from './useMutator';

/**
 * Phases and blocks — the same list, twice.
 *
 * They are DIFFERENT FACTS (a phase is a launch window, a block is a physical
 * group of towers, and a flat can be in Phase 2, North Block) but they are the
 * same SHAPE: a name and an order, owned by a project. One component, so the
 * two can never drift into behaving differently.
 *
 * Deleting either one is safe by construction: both foreign keys are
 * ON DELETE SET NULL, so a phase takes none of its plots with it. The
 * confirmation says so — a warning that overstates the damage gets ignored.
 */

export type GroupRow = { id: string; name: string; display_order: number };
export type GroupTable = 'phases' | 'blocks';

export default function GroupList({
  title, noun, placeholder, table, rows, projectId, companyId, canEdit, mut,
  onChanged, contents, loss, draft, setDraft, confirmKey, setConfirmKey,
}: {
  title: string;
  /** Singular, capitalised — 'Phase'. Used in the delete question. */
  noun: string;
  placeholder: string;
  table: GroupTable;
  /** Already in display order. */
  rows: GroupRow[];
  projectId: string;
  companyId: string;
  canEdit: boolean;
  mut: Mutator;
  /** Re-read the table after a write — these rows are not server props. */
  onChanged: () => void;
  /** What is in this one right now, e.g. '34 plots'. '' when nothing is. */
  contents: (id: string) => string;
  /** The sentence after 'Delete Phase 2?' — what happens to its contents. */
  loss: (row: GroupRow) => string;
  draft: string;
  setDraft: (v: string) => void;
  confirmKey: string | null;
  setConfirmKey: (k: string | null) => void;
}) {
  const db = useMemo(() => createBrowserClient(), []);

  function insertRow(v: { project_id: string; company_id: string; name: string; display_order: number }) {
    return table === 'phases' ? db.from('phases').insert(v) : db.from('blocks').insert(v);
  }
  function updateRow(id: string, patch: { name?: string; display_order?: number }) {
    return table === 'phases'
      ? db.from('phases').update(patch).eq('id', id)
      : db.from('blocks').update(patch).eq('id', id);
  }
  function deleteRow(id: string) {
    return table === 'phases'
      ? db.from('phases').delete().eq('id', id)
      : db.from('blocks').delete().eq('id', id);
  }

  const key = (suffix: string) => `${table}-${suffix}`;

  async function add() {
    const name = draft.trim();
    if (!name) { mut.setError(`Give the ${noun.toLowerCase()} a name.`); return; }
    if (rows.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
      mut.setError(`${name} already exists.`); return;
    }
    const order = rows.reduce((m, r) => Math.max(m, r.display_order), 0) + 1;
    const ok = await mut.run(key('add'), async () =>
      insertRow({ project_id: projectId, company_id: companyId, name, display_order: order }));
    if (ok) { setDraft(''); onChanged(); }
  }

  async function rename(row: GroupRow, next: string) {
    const name = next.trim();
    if (!name || name === row.name) return;
    if (await mut.run(key(`name-${row.id}`), async () => updateRow(row.id, { name }))) onChanged();
  }

  /**
   * Renumber from 1 rather than swapping two values: a list whose orders have
   * collided (every row inserted at 0) cannot be fixed by a swap, and only the
   * rows that actually move are written.
   */
  async function move(index: number, delta: number) {
    const j = index + delta;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[index], next[j]] = [next[j], next[index]];
    const ok = await mut.run(key('order'), async () => {
      for (let i = 0; i < next.length; i += 1) {
        if (next[i].display_order === i + 1) continue;
        const res = await updateRow(next[i].id, { display_order: i + 1 });
        if (res.error) return res;
      }
      return { error: null };
    });
    if (ok) onChanged();
  }

  async function remove(row: GroupRow) {
    setConfirmKey(null);
    if (await mut.run(key(`del-${row.id}`), async () => deleteRow(row.id))) onChanged();
  }

  return (
    <section>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="pj-h3">{title}</h3>
        {rows.length > 0 && <span className="pj-num pj-micro">{rows.length}</span>}
      </div>

      {rows.length === 0 && !canEdit && <p className="pj-micro mt-2">None.</p>}

      {rows.length > 0 && (
        <ul className="mt-2.5 max-w-[720px] list-none border-t border-[color:var(--pj-line-soft)] p-0">
          {rows.map((row, i) => {
            const armed = confirmKey === `${table}-${row.id}`;
            const has = contents(row.id);
            return (
              <li key={row.id} className="st-row flex-wrap">
                <span className="pj-num pj-micro w-4 shrink-0 text-right">{i + 1}</span>

                {canEdit ? (
                  <input
                    key={row.name}
                    className="pj-field min-w-0 flex-1 basis-[140px] border-transparent bg-transparent px-2 py-1 hover:border-[color:var(--pj-line-strong)] focus:border-[color:var(--pj-line-strong)]"
                    defaultValue={row.name}
                    aria-label={`${noun} name`}
                    disabled={mut.busy(key(`name-${row.id}`))}
                    onBlur={(e) => { void rename(row, e.target.value); }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
                      if (e.key === 'Escape') { e.currentTarget.value = row.name; e.currentTarget.blur(); }
                    }}
                  />
                ) : (
                  <span className="min-w-0 flex-1 basis-[140px] px-2 text-[13px] font-medium">{row.name}</span>
                )}

                <span className="pj-micro shrink-0">{has}</span>

                {canEdit && (
                  <span className="flex shrink-0 flex-wrap items-center gap-0.5">
                    {!armed && (
                      <>
                        <button
                          type="button"
                          className="pj-btn pj-btn-quiet pj-btn-sm"
                          aria-label={`Move ${row.name} up`}
                          disabled={i === 0 || mut.busy(key('order'))}
                          onClick={() => { void move(i, -1); }}
                        >
                          <span aria-hidden>↑</span>
                        </button>
                        <button
                          type="button"
                          className="pj-btn pj-btn-quiet pj-btn-sm"
                          aria-label={`Move ${row.name} down`}
                          disabled={i === rows.length - 1 || mut.busy(key('order'))}
                          onClick={() => { void move(i, 1); }}
                        >
                          <span aria-hidden>↓</span>
                        </button>
                      </>
                    )}
                    <Confirm
                      compact
                      armed={armed}
                      onArm={() => setConfirmKey(`${table}-${row.id}`)}
                      onCancel={() => setConfirmKey(null)}
                      onConfirm={() => { void remove(row); }}
                      busy={mut.busy(key(`del-${row.id}`))}
                      trigger="Delete…"
                      question={`Delete ${row.name}? ${loss(row)}`}
                      action={`Delete ${row.name}`}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            className="pj-field w-[180px]"
            value={draft}
            placeholder={placeholder}
            aria-label={`New ${noun.toLowerCase()}`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }}
          />
          <button
            type="button"
            className={`pj-btn pj-btn-ghost pj-btn-sm ${mut.busy(key('add')) ? 'pj-busy' : ''}`}
            disabled={mut.busy(key('add'))}
            onClick={() => { void add(); }}
          >
            {mut.busy(key('add')) ? 'Adding' : 'Add'}
          </button>
        </div>
      )}
    </section>
  );
}
