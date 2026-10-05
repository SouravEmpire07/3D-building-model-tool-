'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import { FACINGS, STATUS_COLOR, STATUS_LABEL, UNIT_STATUSES } from '@/types/db';
import type { Facing, Unit, UnitStatus } from '@/types/db';
import { inr } from '@/lib/format';
import { BUCKETS, fixedName, unitPath } from '@/lib/storage';
import { isValidUnitIdentifier } from '@/lib/tenant';
import FileUpload from './FileUpload';
import UnitMedia from './UnitMedia';
import UnitBulkEdit from './UnitBulkEdit';

/**
 * The units on one floor, with an inline editor and multi-select.
 *
 * Status is separated from the rest on purpose: a viewer (the sales desk) may
 * change status and nothing else, and the database enforces that with a
 * trigger. Showing it as its own control matches what they are allowed to do.
 *
 * `canEdit` defaults to FALSE because this component's parent doesn't know the
 * project rank — so the floor-level bulk action offers status only, which every
 * role may do. Everything else lives in the project inventory table, which does
 * resolve the rank server-side. Pass `canEdit` here if the parent ever learns it.
 */
export default function UnitRows({ units, canEdit = false }: { units: Unit[]; canEdit?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [bulk, setBulk] = useState(false);

  const sorted = useMemo(
    () => [...units].sort(
      (a, b) => a.identifier.localeCompare(b.identifier, undefined, { numeric: true }),
    ),
    [units],
  );

  // Stable across renders: the range walk reads the current order from a ref
  // rather than closing over it.
  const orderRef = useRef<Unit[]>(sorted);
  orderRef.current = sorted;
  const anchorRef = useRef<string | null>(null);

  const toggle = useCallback((id: string, shift: boolean) => {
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
      if (next.has(id)) next.delete(id); else next.add(id);
      anchorRef.current = id;
      return next;
    });
  }, []);

  const selectedUnits = useMemo(
    () => sorted.filter((u) => selected.has(u.id)), [sorted, selected],
  );
  const allSelected = sorted.length > 0 && selected.size === sorted.length;

  async function setStatus(unit: Unit, status: UnitStatus) {
    setBusy(unit.id);
    setError(null);
    const { error: err } = await createBrowserClient()
      .from('units').update({ status }).eq('id', unit.id);
    setBusy(null);
    if (err) { setError(err.message); return; }
    router.refresh();
  }

  if (units.length === 0) {
    return <p className="px-2.5 py-2 text-[12px] text-[color:var(--color-muted)]">No units on this floor yet.</p>;
  }

  return (
    <div className="flex flex-col gap-1">
      {error && (
        <p className="rounded bg-[#fdecec] px-2.5 py-1.5 text-[12px] font-medium text-[color:var(--color-booked)]">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 px-1 pb-0.5">
        <label className="flex cursor-pointer select-none items-center gap-1.5 text-[11.5px] font-medium text-[color:var(--color-muted)]">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => { if (el) el.indeterminate = !allSelected && selected.size > 0; }}
            onChange={() => {
              setSelected(allSelected ? new Set() : new Set(sorted.map((u) => u.id)));
              anchorRef.current = null;
            }}
          />
          Select all
        </label>
        {selected.size > 0 && (
          <>
            <span className="text-[11.5px] font-semibold">{selected.size} selected</span>
            <button
              type="button"
              onClick={() => setBulk(true)}
              className="rounded border border-[color:var(--color-line)] bg-white px-2 py-0.5 text-[11.5px] font-medium hover:bg-[color:var(--color-paper-2)]"
            >
              {canEdit ? 'Bulk edit' : 'Set status'}
            </button>
            <button
              type="button"
              onClick={() => { setSelected(new Set()); anchorRef.current = null; }}
              className="text-[11.5px] text-[color:var(--color-muted)] underline hover:text-[color:var(--color-ink)]"
            >
              Clear
            </button>
          </>
        )}
        <Link
          href={`/admin/projects/${sorted[0].project_id}/inventory`}
          className="ml-auto text-[11.5px] font-medium text-[color:var(--color-accent)] hover:underline"
        >
          All units in this project →
        </Link>
      </div>

      {sorted.map((u) => (
        <div key={u.id} className={`rounded-md border bg-white ${
          selected.has(u.id)
            ? 'border-[color:var(--color-accent)]'
            : 'border-[color:var(--color-line-soft)]'}`}>
          <div className="flex flex-wrap items-center gap-2.5 px-2.5 py-2">
            <input
              type="checkbox"
              checked={selected.has(u.id)}
              onChange={() => {}}
              onClick={(e) => toggle(u.id, e.shiftKey)}
              aria-label={`Select ${u.identifier}`}
            />
            <span className="mono w-[92px] shrink-0 text-[12.5px] font-semibold">{u.identifier}</span>
            <span className="text-[12px] text-[color:var(--color-muted)]">
              {u.type_label ?? (u.bedrooms ? `${u.bedrooms} BHK` : '—')}
            </span>
            <span className="mono text-[12px] text-[color:var(--color-muted)]">
              {Number(u.area_sqft).toLocaleString('en-IN')} ft²
            </span>
            <span className="mono ml-auto text-[12.5px] font-medium">{inr(u.total_price)}</span>

            <select
              value={u.status}
              disabled={busy === u.id}
              onChange={(e) => setStatus(u, e.target.value as UnitStatus)}
              className="rounded border px-1.5 py-1 text-[11.5px] font-semibold"
              style={{ color: STATUS_COLOR[u.status], borderColor: STATUS_COLOR[u.status] }}
            >
              {UNIT_STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setEditing(editing === u.id ? null : u.id)}
              className="rounded border border-[color:var(--color-line)] px-2 py-1 text-[11.5px] font-medium hover:bg-[color:var(--color-paper-2)]"
            >
              {editing === u.id ? 'Close' : 'Edit'}
            </button>
          </div>

          {editing === u.id && (
            <UnitEditor unit={u} onDone={() => { setEditing(null); router.refresh(); }} />
          )}
        </div>
      ))}

      {bulk && selectedUnits.length > 0 && (
        <UnitBulkEdit
          units={selectedUnits}
          canEdit={canEdit}
          onClose={() => setBulk(false)}
          onApplied={() => {
            setBulk(false);
            setSelected(new Set());
            anchorRef.current = null;
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function UnitEditor({ unit, onDone }: { unit: Unit; onDone: () => void }) {
  const [number, setNumber] = useState(unit.number);
  const [typeLabel, setTypeLabel] = useState(unit.type_label ?? '');
  const [area, setArea] = useState(String(unit.area_sqft));
  const [carpet, setCarpet] = useState(unit.carpet_area_sqft?.toString() ?? '');
  const [beds, setBeds] = useState(unit.bedrooms?.toString() ?? '');
  const [facing, setFacing] = useState<string>(unit.facing ?? '');
  const [rate, setRate] = useState(unit.rate_override?.toString() ?? '');
  const [plan, setPlan] = useState(unit.interior_plan_url);
  const [tour, setTour] = useState(unit.tour_360_url ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    // `plan`, `map` and `documents` are static routes under /{project}, so a
    // unit that composed to one of those words would be unreachable with no
    // error to explain it. The pattern is usually bare {number}, so the number
    // is where that collision actually comes from.
    if (!isValidUnitIdentifier(number)) {
      setError(`“${number.trim()}” is a reserved word — the public page for it would never open.`);
      return;
    }

    setSaving(true);
    setError(null);
    const { error: err } = await createBrowserClient().from('units').update({
      number: number.trim(),
      type_label: typeLabel.trim() || null,
      area_sqft: Number(area) || unit.area_sqft,
      carpet_area_sqft: carpet ? Number(carpet) : null,
      bedrooms: beds ? Number(beds) : null,
      facing: (facing || null) as Facing | null,
      rate_override: rate ? Number(rate) : null,
      interior_plan_url: plan,
      tour_360_url: tour.trim() || null,
    }).eq('id', unit.id);
    setSaving(false);
    if (err) { setError(err.message); return; }
    onDone();
  }

  return (
    <div className="border-t border-[color:var(--color-line-soft)] bg-[color:var(--color-paper)] p-3">
      <div className="grid gap-2.5 sm:grid-cols-3">
        <Field label="Number" hint="The identifier recomposes automatically">
          <input className="field mono" value={number} onChange={(e) => setNumber(e.target.value)} />
        </Field>
        <Field label="Type label">
          <input className="field" value={typeLabel} onChange={(e) => setTypeLabel(e.target.value)} />
        </Field>
        <Field label="Bedrooms">
          <input className="field mono" inputMode="numeric" value={beds} onChange={(e) => setBeds(e.target.value)} />
        </Field>
        <Field label="Super built-up ft²">
          <input className="field mono" inputMode="numeric" value={area} onChange={(e) => setArea(e.target.value)} />
        </Field>
        <Field label="Carpet ft²">
          <input className="field mono" inputMode="numeric" value={carpet} onChange={(e) => setCarpet(e.target.value)} />
        </Field>
        <Field label="Facing">
          <select className="field" value={facing} onChange={(e) => setFacing(e.target.value)}>
            <option value="">—</option>
            {FACINGS.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </Field>
        <Field label="Rate override ₹/ft²" hint="Blank uses the project rate + floor rise">
          <input className="field mono" inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>
        <Field label="360° tour URL" hint="A panorama image or tour link">
          <input className="field" value={tour} onChange={(e) => setTour(e.target.value)} />
        </Field>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <FileUpload
          bucket={BUCKETS.media}
          variant="image"
          label="Unit plan"
          hint="The layout drawing shown on the unit page"
          currentUrl={plan}
          path={(file) => unitPath(unit.company_id, unit.id, fixedName('plan', file))}
          onUploaded={setPlan}
          onRemove={() => setPlan(null)}
        />
        <div>
          <UnitMedia unit={unit} />
        </div>
      </div>
      {error && <p className="mt-2 text-[12.5px] font-medium text-[color:var(--color-booked)]">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save unit'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="hd">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-[color:var(--color-muted)]">{hint}</span>}
    </label>
  );
}
