'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { createBrowserClient } from '@/lib/supabase/client';
import { FACINGS, STATUS_COLOR, STATUS_LABEL, UNIT_STATUSES } from '@/types/db';
import type { Database, Facing, Unit, UnitStatus } from '@/types/db';

type UnitUpdate = Database['public']['Tables']['units']['Update'];

export interface BulkFailure {
  identifier: string;
  message: string;
}

export interface BulkResult {
  updated: number;
  failures: BulkFailure[];
}

interface Props {
  /** The selected units, in the order they are shown. */
  units: Unit[];
  /**
   * rank >= CAN_WRITE_RANK. false ⇒ only status is offered, because a viewer
   * may change unit status and nothing else and the database enforces it with
   * a trigger. Never widen this on the client "just to see the fields".
   */
  canEdit: boolean;
  onClose: () => void;
  /** Fired once the run finished and the user dismissed the result. */
  onApplied: (result: BulkResult) => void;
}

/**
 * Bulk editor for a selection of units.
 *
 * Two rules shape the whole component:
 *
 *  1. Every field is independently "leave unchanged", and only the keys the
 *     user actually enabled are sent. A bulk edit that blanks the fields you
 *     didn't fill is data loss, not a convenience.
 *  2. Nothing is written until the exact sentence describing the write has
 *     been shown ("Status → Sold · on 24 units"), and afterwards each row that
 *     failed is named with its own reason rather than collapsed into one box.
 *
 * `identifier` is composed by a database trigger from the project's pattern, so
 * it is never written here — and `number`, which recomposes it, is per-unit by
 * nature (it has to stay unique inside the project) and is deliberately absent.
 */
export default function UnitBulkEdit({ units, canEdit, onClose, onApplied }: Props) {
  const count = units.length;

  const [step, setStep] = useState<'form' | 'confirm' | 'running' | 'done'>('form');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  const [result, setResult] = useState<BulkResult>({ updated: 0, failures: [] });

  // Each field carries its own on/off. Off is the default, and off means the
  // column is not in the payload at all.
  const [onStatus, setOnStatus] = useState(false);
  const [status, setStatus] = useState<UnitStatus>('available');

  const [onType, setOnType] = useState(false);
  const [typeLabel, setTypeLabel] = useState('');

  const [onBeds, setOnBeds] = useState(false);
  const [beds, setBeds] = useState('');

  const [onFacing, setOnFacing] = useState(false);
  const [facing, setFacing] = useState<string>('');

  const [onArea, setOnArea] = useState(false);
  const [area, setArea] = useState('');
  const [onCarpet, setOnCarpet] = useState(false);
  const [carpet, setCarpet] = useState('');
  const [onBuilt, setOnBuilt] = useState(false);
  const [built, setBuilt] = useState('');

  const [onRate, setOnRate] = useState(false);
  const [rateMode, setRateMode] = useState<'set' | 'clear'>('set');
  const [rateValue, setRateValue] = useState('');

  // Portals need a DOM. The modal is only mounted after a click so this is
  // belt and braces, but it keeps the component safe to render anywhere.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const running = step === 'running';
  const close = useCallback(() => { if (!running) onClose(); }, [running, onClose]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') close(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  /**
   * Turn the enabled fields into the payload plus the human sentences the
   * confirm step reads out. Returns a message instead when something typed
   * would be refused by a column check anyway.
   */
  const build = useCallback((): { patch: UnitUpdate; lines: string[] } | { message: string } => {
    const patch: UnitUpdate = {};
    const lines: string[] = [];

    if (onStatus) {
      patch.status = status;
      lines.push(`Status → ${STATUS_LABEL[status]}`);
    }

    if (canEdit) {
      if (onType) {
        const t = typeLabel.trim();
        patch.type_label = t || null;
        lines.push(t ? `Type label → ${t}` : 'Type label → cleared');
      }

      if (onBeds) {
        const t = beds.trim();
        if (!t) {
          patch.bedrooms = null;
          lines.push('Bedrooms → cleared');
        } else {
          const n = Number(t);
          if (!Number.isInteger(n) || n < 0) return { message: 'Bedrooms must be a whole number, 0 or more.' };
          patch.bedrooms = n;
          lines.push(`Bedrooms → ${n}`);
        }
      }

      if (onFacing) {
        patch.facing = (facing || null) as Facing | null;
        lines.push(facing ? `Facing → ${facing}` : 'Facing → cleared');
      }

      if (onArea) {
        const n = Number(area.trim());
        if (!area.trim() || !Number.isFinite(n) || n <= 0) {
          return { message: 'Super built-up area must be a number greater than 0 — it is the pricing area and cannot be blank.' };
        }
        patch.area_sqft = n;
        lines.push(`Super built-up → ${n.toLocaleString('en-IN')} ft²`);
      }

      const optionalArea = (
        on: boolean, raw: string, key: 'carpet_area_sqft' | 'built_up_area_sqft', label: string,
      ): string | null => {
        if (!on) return null;
        const t = raw.trim();
        if (!t) {
          patch[key] = null;
          lines.push(`${label} → cleared`);
          return null;
        }
        const n = Number(t);
        if (!Number.isFinite(n) || n <= 0) return `${label} must be a number greater than 0, or blank to clear it.`;
        patch[key] = n;
        lines.push(`${label} → ${n.toLocaleString('en-IN')} ft²`);
        return null;
      };
      const carpetErr = optionalArea(onCarpet, carpet, 'carpet_area_sqft', 'Carpet');
      if (carpetErr) return { message: carpetErr };
      const builtErr = optionalArea(onBuilt, built, 'built_up_area_sqft', 'Built-up');
      if (builtErr) return { message: builtErr };

      if (onRate) {
        if (rateMode === 'clear') {
          patch.rate_override = null;
          lines.push('Rate override → cleared (project rate + floor rise applies)');
        } else {
          const n = Number(rateValue.trim());
          if (!rateValue.trim() || !Number.isFinite(n) || n < 0) {
            return { message: 'Give a rate of 0 or more, or choose “Clear the override”.' };
          }
          patch.rate_override = n;
          lines.push(`Rate override → ₹${n.toLocaleString('en-IN')}/ft²`);
        }
      }
    }

    if (lines.length === 0) return { message: 'Turn on at least one field. Everything left off stays exactly as it is.' };
    return { patch, lines };
  }, [
    canEdit, onStatus, status, onType, typeLabel, onBeds, beds, onFacing, facing,
    onArea, area, onCarpet, carpet, onBuilt, built, onRate, rateMode, rateValue,
  ]);

  const [plan, setPlan] = useState<{ patch: UnitUpdate; lines: string[] } | null>(null);

  function review() {
    const built2 = build();
    if ('message' in built2) { setError(built2.message); return; }
    setError(null);
    setPlan(built2);
    setStep('confirm');
  }

  const labelOf = useMemo(() => {
    const m = new Map<string, string>();
    units.forEach((u) => m.set(u.id, u.identifier));
    return m;
  }, [units]);

  /**
   * Write in chunks and account for every row.
   *
   * A chunked `update … in (…)` returns the rows it actually touched, so rows
   * that RLS silently skipped show up as the difference and can be named. A
   * chunk that raises (the viewer-role column guard, a check constraint) is
   * retried one row at a time purely so the failure can be attributed to the
   * rows it belongs to instead of to all 25.
   */
  async function apply() {
    if (!plan) return;
    setStep('running');
    setDone(0);

    const db = createBrowserClient();
    const ids = units.map((u) => u.id);
    const failures: BulkFailure[] = [];
    let updated = 0;
    const CHUNK = 25;

    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK);
      const { data, error: err } = await db
        .from('units').update(plan.patch).in('id', chunk).select('id');

      if (err) {
        for (const id of chunk) {
          const { error: one } = await db
            .from('units').update(plan.patch).eq('id', id).select('id');
          if (one) failures.push({ identifier: labelOf.get(id) ?? id, message: one.message });
          else updated += 1;
        }
      } else {
        const touched = new Set((data ?? []).map((r) => r.id));
        updated += touched.size;
        for (const id of chunk) {
          if (!touched.has(id)) {
            failures.push({
              identifier: labelOf.get(id) ?? id,
              message: 'Refused — your role does not allow changing this unit.',
            });
          }
        }
      }
      setDone(Math.min(i + CHUNK, ids.length));
    }

    setResult({ updated, failures });
    setStep('done');
  }

  if (!mounted) return null;

  const priceMoves = Boolean(plan && ('area_sqft' in plan.patch || 'rate_override' in plan.patch));

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(20,26,34,0.45)] p-4"
      onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}
    >
      <div className="flex max-h-[88dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-xl border border-[color:var(--color-line)] bg-white shadow-[0_18px_50px_rgba(20,26,34,0.28)]">
        <header className="shrink-0 border-b border-[color:var(--color-line-soft)] px-5 py-4">
          <h2 className="text-[16px] font-semibold tracking-tight">
            {step === 'done'
              ? 'Result'
              : step === 'form'
                ? `Edit ${count} selected unit${count === 1 ? '' : 's'}`
                : `Apply to ${count} unit${count === 1 ? '' : 's'}`}
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[color:var(--color-muted)]">
            {step === 'form'
              ? 'Turn on only what you want to change. Everything left off is untouched.'
              : step === 'confirm'
                ? 'This is exactly what will be written.'
                : step === 'running'
                  ? `Writing ${done} of ${count}…`
                  : `${result.updated} of ${count} updated.`}
          </p>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {step === 'form' && (
            <div className="flex flex-col gap-2.5">
              <Toggle
                title="Status"
                on={onStatus}
                onToggle={setOnStatus}
                hint="The only field a viewer may change."
              >
                <select
                  className="field"
                  disabled={!onStatus}
                  value={status}
                  onChange={(e) => setStatus(e.target.value as UnitStatus)}
                  style={onStatus ? { color: STATUS_COLOR[status], fontWeight: 600 } : undefined}
                >
                  {UNIT_STATUSES.map((s) => (
                    <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                  ))}
                </select>
              </Toggle>

              {!canEdit && (
                <p className="rounded-md bg-[color:var(--color-paper)] px-3 py-2.5 text-[12.5px] text-[color:var(--color-muted)]">
                  Your role on this project is viewer: status is yours to move, and the
                  database refuses everything else. Ask the company owner for editor access
                  to change type, area, facing or rate.
                </p>
              )}

              {canEdit && (
                <>
                  <Toggle title="Type label" on={onType} onToggle={setOnType}
                          hint="Leave the box empty to clear it.">
                    <input className="field" disabled={!onType} value={typeLabel}
                           placeholder="2BHK-A"
                           onChange={(e) => setTypeLabel(e.target.value)} />
                  </Toggle>

                  <Toggle title="Bedrooms" on={onBeds} onToggle={setOnBeds}
                          hint="Leave empty to clear it.">
                    <input className="field mono" disabled={!onBeds} inputMode="numeric"
                           value={beds} onChange={(e) => setBeds(e.target.value)} />
                  </Toggle>

                  <Toggle title="Facing" on={onFacing} onToggle={setOnFacing}>
                    <select className="field" disabled={!onFacing} value={facing}
                            onChange={(e) => setFacing(e.target.value)}>
                      <option value="">— clear it</option>
                      {FACINGS.map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </Toggle>

                  <Toggle title="Super built-up ft²" on={onArea} onToggle={setOnArea}
                          hint="The pricing area. It cannot be blank, and the total price recalculates.">
                    <input className="field mono" disabled={!onArea} inputMode="decimal"
                           value={area} onChange={(e) => setArea(e.target.value)} />
                  </Toggle>

                  <Toggle title="Carpet ft²" on={onCarpet} onToggle={setOnCarpet}
                          hint="Leave empty to clear it.">
                    <input className="field mono" disabled={!onCarpet} inputMode="decimal"
                           value={carpet} onChange={(e) => setCarpet(e.target.value)} />
                  </Toggle>

                  <Toggle title="Built-up ft²" on={onBuilt} onToggle={setOnBuilt}
                          hint="Leave empty to clear it.">
                    <input className="field mono" disabled={!onBuilt} inputMode="decimal"
                           value={built} onChange={(e) => setBuilt(e.target.value)} />
                  </Toggle>

                  <Toggle title="Rate override ₹/ft²" on={onRate} onToggle={setOnRate}>
                    <div className="flex flex-col gap-2">
                      <label className="flex items-center gap-2 text-[13px]">
                        <input type="radio" disabled={!onRate} checked={rateMode === 'set'}
                               onChange={() => setRateMode('set')} />
                        <span>Set to</span>
                        <input className="field mono w-32" disabled={!onRate || rateMode !== 'set'}
                               inputMode="decimal" value={rateValue}
                               onChange={(e) => setRateValue(e.target.value)} />
                      </label>
                      <label className="flex items-center gap-2 text-[13px]">
                        <input type="radio" disabled={!onRate} checked={rateMode === 'clear'}
                               onChange={() => setRateMode('clear')} />
                        <span>Clear the override — fall back to the project rate + floor rise</span>
                      </label>
                    </div>
                  </Toggle>

                  <p className="px-1 text-[11.5px] text-[color:var(--color-muted)]">
                    Unit numbers aren&rsquo;t here: the identifier is composed from the number by
                    the database and has to stay unique inside the project, so numbers are
                    changed one unit at a time.
                  </p>
                </>
              )}
            </div>
          )}

          {step === 'confirm' && plan && (
            <div className="flex flex-col gap-3">
              <ul className="flex flex-col gap-1.5">
                {plan.lines.map((l) => (
                  <li key={l} className="rounded-md border border-[color:var(--color-line-soft)] bg-[color:var(--color-paper)] px-3 py-2 text-[13.5px] font-medium">
                    {l}
                  </li>
                ))}
              </ul>
              <p className="text-[13px] text-[color:var(--color-muted)]">
                on <strong className="text-[color:var(--color-ink)]">{count}</strong> unit
                {count === 1 ? '' : 's'}
                {priceMoves && ' — total prices recalculate from the new figures.'}
              </p>
              <IdentifierList units={units} />
            </div>
          )}

          {step === 'running' && (
            <div className="py-6">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[color:var(--color-line-soft)]">
                <div className="h-full bg-[color:var(--color-accent)] transition-[width]"
                     style={{ width: `${count ? (done / count) * 100 : 0}%` }} />
              </div>
              <p className="mt-3 text-center text-[13px] text-[color:var(--color-muted)]">
                Don&rsquo;t close this — {done} of {count} written.
              </p>
            </div>
          )}

          {step === 'done' && (
            <div className="flex flex-col gap-3">
              <p className="text-[14px] font-medium">
                {result.updated} unit{result.updated === 1 ? '' : 's'} updated
                {result.failures.length > 0 && `, ${result.failures.length} refused`}.
              </p>
              {result.failures.length > 0 && (
                <div className="rounded-md border border-[color:var(--color-line)] bg-white">
                  <p className="border-b border-[color:var(--color-line-soft)] px-3 py-2 text-[12px] font-semibold text-[color:var(--color-booked)]">
                    These rows were not changed
                  </p>
                  <ul className="max-h-56 overflow-y-auto">
                    {result.failures.map((f) => (
                      <li key={f.identifier}
                          className="flex gap-3 border-b border-[color:var(--color-line-soft)] px-3 py-1.5 text-[12.5px] last:border-b-0">
                        <span className="mono w-[110px] shrink-0 font-semibold">{f.identifier}</span>
                        <span className="text-[color:var(--color-muted)]">{f.message}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {error && (
            <p className="mt-3 rounded-md bg-[#fdecec] px-3 py-2 text-[12.5px] font-medium text-[color:var(--color-booked)]">
              {error}
            </p>
          )}
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-[color:var(--color-line-soft)] px-5 py-3.5">
          {step === 'form' && (
            <>
              <button type="button" className="btn btn-ghost" onClick={close}>Cancel</button>
              <button type="button" className="btn" onClick={review}>Review change</button>
            </>
          )}
          {step === 'confirm' && (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setStep('form')}>Back</button>
              <button type="button" className="btn" onClick={apply}>
                Apply to {count} unit{count === 1 ? '' : 's'}
              </button>
            </>
          )}
          {step === 'running' && <button type="button" className="btn" disabled>Writing…</button>}
          {step === 'done' && (
            <button type="button" className="btn" onClick={() => onApplied(result)}>Done</button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function IdentifierList({ units }: { units: Unit[] }) {
  const shown = units.slice(0, 60);
  return (
    <div>
      <p className="hd mb-1.5">Units</p>
      <div className="flex flex-wrap gap-1">
        {shown.map((u) => (
          <span key={u.id}
                className="mono rounded bg-[color:var(--color-paper-2)] px-1.5 py-0.5 text-[11px] font-medium">
            {u.identifier}
          </span>
        ))}
        {units.length > shown.length && (
          <span className="px-1 py-0.5 text-[11px] text-[color:var(--color-muted)]">
            +{units.length - shown.length} more
          </span>
        )}
      </div>
    </div>
  );
}

function Toggle({
  title, hint, on, onToggle, children,
}: {
  title: string;
  hint?: string;
  on: boolean;
  onToggle: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-lg border p-3 ${
      on ? 'border-[color:var(--color-line)] bg-white'
         : 'border-[color:var(--color-line-soft)] bg-[color:var(--color-paper)]'}`}>
      <label className="mb-2 flex cursor-pointer select-none items-center gap-2">
        <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />
        <span className="text-[13.5px] font-semibold">{title}</span>
        {!on && (
          <span className="text-[11.5px] text-[color:var(--color-faint)]">unchanged</span>
        )}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-[11.5px] text-[color:var(--color-muted)]">{hint}</p>}
    </div>
  );
}
