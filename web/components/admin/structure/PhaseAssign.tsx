'use client';

import { useMemo, useRef, useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';
import { STATUS_COLOR, STATUS_LABEL } from '@/types/db';
import type { Phase, Unit } from '@/types/db';
import type { Mutator } from './useMutator';

/**
 * Which plots are in which launch phase — and moving a hundred of them at once.
 *
 * A dropdown on every plot row is the obvious design and the wrong one: a
 * plotted project is three hundred rows and phases are assigned in blocks of
 * fifty, so the work is a SELECTION and one move, not three hundred separate
 * decisions. Grouping by phase means the list is also the report — "what is in
 * Phase 2" is answered by looking, with nothing to press.
 *
 * PostgREST puts `in.(…)` filters in the query string, so a move is chunked:
 * three hundred UUIDs in one URL is roughly 11 KB and would be refused.
 */

const CHUNK = 100;
const UNASSIGNED = '__none__';

export default function PhaseAssign({
  units, phases, assigned, canEdit, mut, noun, nounPlural, onAssigned,
}: {
  /** Only the units that hang off the project itself — plots, never flats. */
  units: Unit[];
  phases: Phase[];
  /** unit id → phase id. Read straight from the table; not a server prop. */
  assigned: Map<string, string | null>;
  canEdit: boolean;
  mut: Mutator;
  noun: string;
  nounPlural: string;
  onAssigned: (ids: string[], phaseId: string | null) => void;
}) {
  const db = useMemo(() => createBrowserClient(), []);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState<string>('all');
  // Null until they pick one: the phases arrive after mount, so a default
  // captured at first render would stay stuck on "no phase" forever.
  const [target, setTarget] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  const canAssign = canEdit && phases.length > 0;
  const destination = target && (target === UNASSIGNED || phases.some((p) => p.id === target))
    ? target
    : phases[0]?.id ?? UNASSIGNED;

  const sorted = useMemo(
    () => [...units].sort(
      (a, b) => a.identifier.localeCompare(b.identifier, undefined, { numeric: true }),
    ),
    [units],
  );

  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () => sorted.filter((u) => {
      if (q && !u.identifier.toLowerCase().includes(q)) return false;
      if (only === 'all') return true;
      const p = assigned.get(u.id) ?? null;
      return only === UNASSIGNED ? p === null : p === only;
    }),
    [sorted, q, only, assigned],
  );

  /** Unassigned first: it is the work queue, and the phases below it are the record. */
  const groups = useMemo(() => {
    const out: { id: string; name: string; list: Unit[] }[] = [];
    const bucket = new Map<string, Unit[]>();
    visible.forEach((u) => {
      const k = assigned.get(u.id) ?? UNASSIGNED;
      const l = bucket.get(k) ?? [];
      l.push(u);
      bucket.set(k, l);
    });
    const loose = bucket.get(UNASSIGNED) ?? [];
    if (loose.length || only === 'all' || only === UNASSIGNED) {
      out.push({ id: UNASSIGNED, name: 'No phase', list: loose });
    }
    phases.forEach((p) => {
      if (only !== 'all' && only !== p.id) return;
      out.push({ id: p.id, name: p.name, list: bucket.get(p.id) ?? [] });
    });
    return out;
  }, [visible, assigned, phases, only]);

  // The range walk reads the order that is on screen right now, not a closure
  // captured when the handler was made.
  const orderRef = useRef<Unit[]>(visible);
  orderRef.current = groups.flatMap((g) => g.list);
  const anchorRef = useRef<string | null>(null);

  function toggle(id: string, shift: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      const order = orderRef.current;
      const anchor = anchorRef.current;
      if (shift && anchor && anchor !== id) {
        const from = order.findIndex((u) => u.id === anchor);
        const to = order.findIndex((u) => u.id === id);
        if (from >= 0 && to >= 0) {
          const [lo, hi] = from < to ? [from, to] : [to, from];
          for (let i = lo; i <= hi; i += 1) next.add(order[i].id);
          return next;
        }
      }
      anchorRef.current = id;
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function moveTo(phaseId: string | null) {
    const ids = [...selected];
    if (!ids.length) return;
    const ok = await mut.run('assign', async () => {
      for (let i = 0; i < ids.length; i += CHUNK) {
        const res = await db.from('units').update({ phase_id: phaseId }).in('id', ids.slice(i, i + CHUNK));
        if (res.error) return res;
      }
      return { error: null };
    });
    if (ok) { onAssigned(ids, phaseId); setSelected(new Set()); }
  }

  const placed = units.filter((u) => assigned.get(u.id)).length;
  const targetName = destination === UNASSIGNED
    ? 'no phase'
    : phases.find((p) => p.id === destination)?.name ?? 'no phase';

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="pj-h3">{nounPlural.charAt(0).toUpperCase() + nounPlural.slice(1)} by phase</h3>
        {units.length > 0 && phases.length > 0 && (
          <span className="pj-num pj-micro">{placed} of {units.length} assigned</span>
        )}
      </div>

      {units.length === 0 ? (
        <p className="pj-micro mt-2">No {nounPlural} yet.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              className="pj-field w-[170px]"
              value={query}
              placeholder={`Find a ${noun}`}
              aria-label={`Find a ${noun}`}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="pj-field w-auto"
              value={only}
              aria-label="Show"
              onChange={(e) => setOnly(e.target.value)}
            >
              <option value="all">All phases</option>
              <option value={UNASSIGNED}>No phase</option>
              {phases.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>

          {canAssign && selected.size > 0 && (
            <div className="st-bar pj-open mt-3">
              <span className="pj-num text-[12.5px] font-semibold">
                {selected.size} selected
              </span>
              <select
                className="pj-field w-auto"
                value={destination}
                aria-label="Move to"
                onChange={(e) => setTarget(e.target.value)}
              >
                {phases.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                <option value={UNASSIGNED}>No phase</option>
              </select>
              <button
                type="button"
                className={`pj-btn pj-btn-sm ${mut.busy('assign') ? 'pj-busy' : ''}`}
                disabled={mut.busy('assign')}
                onClick={() => { void moveTo(destination === UNASSIGNED ? null : destination); }}
              >
                {mut.busy('assign') ? 'Moving' : `Move to ${targetName}`}
              </button>
              <button
                type="button"
                className="pj-btn pj-btn-quiet pj-btn-sm ml-auto"
                onClick={() => setSelected(new Set())}
              >
                Clear
              </button>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-4">
            {groups.map((g) => {
              const shut = collapsed.has(g.id);
              return (
                <div key={g.id}>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[color:var(--pj-line-soft)] pb-1.5">
                    <span className="text-[13px] font-semibold">{g.name}</span>
                    <span className="pj-num pj-micro">{g.list.length}</span>
                    <span className="ml-auto flex items-center gap-1">
                      {canAssign && g.list.length > 0 && (
                        <button
                          type="button"
                          className="pj-btn pj-btn-quiet pj-btn-sm"
                          onClick={() => setSelected((prev) => {
                            const next = new Set(prev);
                            g.list.forEach((u) => next.add(u.id));
                            return next;
                          })}
                        >
                          Select all
                        </button>
                      )}
                      {g.list.length > 0 && (
                        <button
                          type="button"
                          className="pj-btn pj-btn-quiet pj-btn-sm"
                          aria-expanded={!shut}
                          onClick={() => setCollapsed((prev) => {
                            const next = new Set(prev);
                            if (next.has(g.id)) next.delete(g.id); else next.add(g.id);
                            return next;
                          })}
                        >
                          {shut ? 'Show' : 'Hide'}
                        </button>
                      )}
                    </span>
                  </div>

                  {g.list.length === 0 ? (
                    <p className="pj-micro mt-2">Empty.</p>
                  ) : !shut && (
                    <div className="st-grid mt-2" role="group" aria-label={g.name}>
                      {g.list.map((u) => {
                        const on = selected.has(u.id);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            className="st-chip"
                            aria-pressed={on}
                            disabled={!canAssign || mut.busy('assign')}
                            title={`${u.identifier} — ${STATUS_LABEL[u.status]}`}
                            onClick={(e) => toggle(u.id, e.shiftKey)}
                          >
                            <i className="st-dot" style={{ background: STATUS_COLOR[u.status] }} />
                            <span className="st-name">{u.identifier}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {canEdit && phases.length === 0 && (
            <p className="pj-hint mt-3">Add a phase above to group these.</p>
          )}
          {canAssign && <p className="pj-hint mt-3">Shift-click for a range.</p>}
        </>
      )}
    </section>
  );
}
