'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import { inr } from '@/lib/format';
import type { ChargeBasis, ChargeKind, ChargeTemplate, Project } from '@/types/db';
import { sayError } from './errors';

/**
 * The project's charge catalogue — the thing the tables and the `unit_charges`
 * RPC were built for and that no screen has ever written.
 *
 * THE CONVENTION IS FIXED AND IT IS THE REASON THIS EDITOR EXISTS.
 *   base  = base rate × area, EXCLUDING every premium
 *   total = base + each line below, itemised
 * A corner or park-facing premium is a ROW here, never a bump folded into the
 * rate: the buyer's price panel shows every line and what it cost, and a rate
 * with a premium baked into it cannot be taken apart again afterwards.
 *
 * FOUR SHAPES, NOT THREE. A percentage needs to say what it is a percentage OF.
 * Most are of base; registration and stamp duty are levied on base plus the
 * other charges, which is exactly why `charge_basis` exists and why the Aster
 * Grove seed already carries such a row. Offering only "% of base" would make
 * this screen mislabel data it did not write — so the basis rides in the same
 * select as the kind, and no extra control appears.
 *
 * Writes go straight to `charge_templates` under RLS (`can_write_project`).
 * `charge_templates_after_write` then recomputes `units.total_price` for every
 * unit in the project, so the public all-in price follows on its own.
 */

interface Props {
  project: Project;
  templates: ChargeTemplate[];
  /** template id → how many units override that line. Deleting takes them too. */
  overrides: Record<string, number>;
  /** The area the example line prices against — a real unit's, where there is one. */
  exampleArea: number;
  canEdit: boolean;
}

/** kind and basis as one choice, because that is how it is decided. */
type Shape = 'per_sqft' | 'percentage' | 'percentage_all' | 'flat';

const SHAPE_LABEL: Record<Shape, string> = {
  per_sqft: '₹ / ft²',
  percentage: '% of base',
  percentage_all: '% of base + charges',
  flat: '₹ flat',
};

const SHAPES: Shape[] = ['per_sqft', 'percentage', 'percentage_all', 'flat'];

function shapeOf(kind: ChargeKind, basis: ChargeBasis): Shape {
  if (kind !== 'percentage') return kind;
  return basis === 'base_plus_charges' ? 'percentage_all' : 'percentage';
}

function kindOf(s: Shape): ChargeKind {
  return s === 'percentage_all' ? 'percentage' : s;
}

function basisOf(s: Shape): ChargeBasis {
  return s === 'percentage_all' ? 'base_plus_charges' : 'base';
}

type Draft = {
  /** The row's database id, or null while it is still only on this screen. */
  id: string | null;
  key: string;
  label: string;
  shape: Shape;
  value: string;
  removed: boolean;
};

/**
 * The lines almost every project of this kind carries, offered once, on an
 * empty list. They differ by kind and that is not decoration: GST is not
 * charged on the sale of land, and a plot has no clubhouse to buy into.
 */
const SUGGESTED: Record<'plotted' | 'built', { label: string; shape: Shape; value: string }[]> = {
  plotted: [
    { label: 'Corner premium', shape: 'per_sqft', value: '300' },
    { label: 'Park facing', shape: 'per_sqft', value: '200' },
    { label: 'Khata & registration', shape: 'percentage', value: '6.6' },
    { label: 'Water & power deposit', shape: 'flat', value: '95000' },
  ],
  built: [
    { label: 'Amenities', shape: 'per_sqft', value: '250' },
    { label: 'Car parking', shape: 'flat', value: '350000' },
    { label: 'Club membership', shape: 'flat', value: '250000' },
    { label: 'GST', shape: 'percentage', value: '5' },
  ],
};

let seq = 0;
const nextKey = () => `new-${(seq += 1)}`;

function toDraft(t: ChargeTemplate): Draft {
  return {
    id: t.id,
    key: t.id,
    label: t.label,
    shape: shapeOf(t.kind, t.basis),
    value: String(t.value),
    removed: false,
  };
}

export default function ChargesEditor({
  project, templates, overrides, exampleArea, canEdit,
}: Props) {
  const router = useRouter();

  const [rows, setRows] = useState<Draft[]>(() => templates.map(toDraft));
  /**
   * What the database last told us. The `templates` prop is NOT used for this:
   * after a save the freshly inserted rows have ids this component learned
   * before `router.refresh()` came back, and diffing against the stale prop
   * would make the next Save insert those lines a second time.
   */
  const [server, setServer] = useState<ChargeTemplate[]>(templates);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const live = rows.filter((r) => !r.removed);
  const rate = Number(project.base_rate_per_sqft) || 0;
  const base = rate * exampleArea;

  /**
   * What the catalogue does to one real unit. The same arithmetic as
   * `public.unit_total_price`, deliberately — a rate and two percentages are
   * not a sum anyone can check in their head, and getting it wrong here would
   * be worse than not showing it.
   */
  const example = useMemo(() => {
    let flat = 0;
    let pctBase = 0;
    let pctAll = 0;
    for (const r of live) {
      const v = Number(r.value) || 0;
      if (r.shape === 'flat') flat += v;
      else if (r.shape === 'per_sqft') flat += v * exampleArea;
      else if (r.shape === 'percentage') pctBase += v;
      else pctAll += v;
    }
    const charges = flat + (base * pctBase) / 100 + ((base + flat) * pctAll) / 100;
    return { charges, total: base + charges };
  }, [live, base, exampleArea]);

  const dirty = useMemo(() => {
    if (rows.some((r) => r.removed || !r.id)) return true;
    if (rows.length !== server.length) return true;
    return rows.some((r, i) => {
      const t = server.find((x) => x.id === r.id);
      if (!t) return true;
      return t.label !== r.label.trim()
        || shapeOf(t.kind, t.basis) !== r.shape
        || Number(t.value) !== Number(r.value)
        || server[i]?.id !== r.id;
    });
  }, [rows, server]);

  function patch(key: string, next: Partial<Draft>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...next } : r)));
    setSaved(false);
  }

  function move(key: string, by: -1 | 1) {
    setRows((prev) => {
      const i = prev.findIndex((r) => r.key === key);
      const j = i + by;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setSaved(false);
  }

  function add(seed?: { label: string; shape: Shape; value: string }) {
    setRows((prev) => [
      ...prev,
      {
        id: null,
        key: nextKey(),
        label: seed?.label ?? '',
        shape: seed?.shape ?? 'per_sqft',
        value: seed?.value ?? '',
        removed: false,
      },
    ]);
    setSaved(false);
  }

  /**
   * One pass: delete what was struck out, update what moved or changed, insert
   * what is new. Order is the row's position in the list, so a reorder is just
   * a `display_order` rewrite and nothing else has to know about it.
   */
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const keep = rows.filter((r) => !r.removed);
    if (keep.some((r) => !r.label.trim() || r.value.trim() === '')) {
      setError('Every charge needs a label and an amount.');
      return;
    }
    if (keep.some((r) => !Number.isFinite(Number(r.value)) || Number(r.value) < 0)) {
      setError('An amount has to be a number, and not a negative one.');
      return;
    }

    setBusy(true);
    const db = createBrowserClient();

    const gone = rows.filter((r) => r.removed && r.id).map((r) => r.id as string);
    if (gone.length) {
      const { error: e1 } = await db.from('charge_templates').delete().in('id', gone);
      if (e1) { setBusy(false); setError(sayError(e1)); return; }
    }

    for (const [i, r] of keep.entries()) {
      const row = {
        label: r.label.trim(),
        kind: kindOf(r.shape),
        basis: basisOf(r.shape),
        value: Number(r.value),
        display_order: i,
      };
      const { error: e2 } = r.id
        ? await db.from('charge_templates').update(row).eq('id', r.id)
        : await db.from('charge_templates').insert({
            ...row,
            project_id: project.id,
            company_id: project.company_id,
          });
      if (e2) { setBusy(false); setError(sayError(e2)); return; }
    }

    // Re-read rather than guess: the inserts hand back ids this screen has to
    // hold, or the next Save would add the same lines again.
    const { data: fresh } = await db
      .from('charge_templates')
      .select('*')
      .eq('project_id', project.id)
      .order('display_order');
    const list = (fresh as ChargeTemplate[] | null) ?? [];
    setServer(list);
    setRows(list.map(toDraft));

    setBusy(false);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2400);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {rows.length === 0 ? (
        <p className="pj-lead">No charges yet.</p>
      ) : (
        <ul className="flex flex-col border-t border-[color:var(--pj-line-soft)]">
          {rows.map((r, i) => (
            <li
              key={r.key}
              className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-[color:var(--pj-line-soft)] py-2.5 sm:gap-x-3"
            >
              {r.removed ? (
                <>
                  <span className="min-w-0 flex-1 text-[13px] line-through decoration-[color:var(--pj-line-strong)]">
                    {r.label || 'Untitled charge'}
                  </span>
                  <span className="pj-micro">
                    Removed on save
                    {overrides[r.id ?? ''] ? ` · ${overrides[r.id ?? '']} unit price override(s) go too` : ''}
                  </span>
                  <button
                    type="button"
                    className="pj-btn pj-btn-quiet"
                    onClick={() => patch(r.key, { removed: false })}
                  >
                    Undo
                  </button>
                </>
              ) : (
                <>
                  <label className="min-w-[150px] flex-1 basis-full sm:basis-0">
                    <span className="sr-only">Charge label</span>
                    <input
                      className="pj-field"
                      value={r.label}
                      disabled={!canEdit}
                      placeholder="Amenities"
                      onChange={(ev) => patch(r.key, { label: ev.target.value })}
                    />
                  </label>

                  <label className="min-w-[126px] flex-1 sm:w-[168px] sm:flex-none">
                    <span className="sr-only">Charged as</span>
                    <select
                      className="pj-field"
                      value={r.shape}
                      disabled={!canEdit}
                      onChange={(ev) => patch(r.key, { shape: ev.target.value as Shape })}
                    >
                      {SHAPES.map((s) => (
                        <option key={s} value={s}>{SHAPE_LABEL[s]}</option>
                      ))}
                    </select>
                  </label>

                  <label className="w-[84px] sm:w-[104px]">
                    <span className="sr-only">Amount</span>
                    <input
                      className="pj-field pj-num"
                      inputMode="decimal"
                      value={r.value}
                      disabled={!canEdit}
                      placeholder={r.shape.startsWith('percentage') ? '5' : '250'}
                      onChange={(ev) => patch(r.key, { value: ev.target.value })}
                    />
                  </label>

                  {canEdit && (
                    <span className="flex shrink-0 items-center">
                      <button
                        type="button"
                        className="pj-icon-btn"
                        aria-label={`Move ${r.label || 'charge'} up`}
                        disabled={i === 0}
                        onClick={() => move(r.key, -1)}
                      >
                        <span aria-hidden>↑</span>
                      </button>
                      <button
                        type="button"
                        className="pj-icon-btn"
                        aria-label={`Move ${r.label || 'charge'} down`}
                        disabled={i === rows.length - 1}
                        onClick={() => move(r.key, 1)}
                      >
                        <span aria-hidden>↓</span>
                      </button>
                      <button
                        type="button"
                        className="pj-icon-btn"
                        aria-label={`Remove ${r.label || 'charge'}`}
                        onClick={() =>
                          r.id
                            ? patch(r.key, { removed: true })
                            : setRows((prev) => prev.filter((x) => x.key !== r.key))
                        }
                      >
                        <span aria-hidden>×</span>
                      </button>
                    </span>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="pj-btn pj-btn-ghost pj-btn-sm" onClick={() => add()}>
            Add a charge
          </button>
          {/* Offered while the SAVED catalogue is empty, minus whatever has
              already been taken — so all four stay reachable while a new list
              is being drafted, and they are gone for good once it exists. */}
          {server.length === 0
            && SUGGESTED[project.kind === 'plotted' ? 'plotted' : 'built']
              .filter((s) => !rows.some((r) => r.label.trim() === s.label))
              .map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className="pj-btn pj-btn-quiet"
                  onClick={() => add(s)}
                >
                  + {s.label}
                </button>
              ))}
        </div>
      )}

      {/* What the catalogue does to one unit, in the numbers they will be asked
          about. Only shown once there is a rate to price against. */}
      {rate > 0 && exampleArea > 0 && (
        <p className="pj-num pj-meta">
          On {exampleArea.toLocaleString('en-IN')} ft² · base {inr(base)} · charges{' '}
          {inr(example.charges)} · all-in{' '}
          <span className="font-semibold text-[color:var(--pj-ink)]">{inr(example.total)}</span>
        </p>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className={`pj-btn ${busy ? 'pj-busy' : ''}`}
            disabled={busy || !dirty}
          >
            {busy ? 'Saving' : 'Save charges'}
          </button>
          {error ? (
            <p role="status" className="pj-alert-t pj-open max-w-[68ch] text-[12.5px] font-medium">
              {error}
            </p>
          ) : saved ? (
            <p role="status" className="pj-act-t pj-open text-[12.5px] font-medium">
              Saved · every unit repriced
            </p>
          ) : null}
        </div>
      )}
    </form>
  );
}
