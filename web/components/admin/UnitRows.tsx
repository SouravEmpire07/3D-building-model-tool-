'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import { FACINGS, STATUS_COLOR, STATUS_LABEL, UNIT_STATUSES } from '@/types/db';
import type { Facing, Unit, UnitStatus } from '@/types/db';
import { inr } from '@/lib/format';

/**
 * The units on one floor, with an inline editor.
 *
 * Status is separated from the rest on purpose: a viewer (the sales desk) may
 * change status and nothing else, and the database enforces that with a
 * trigger. Showing it as its own control matches what they are allowed to do.
 */
export default function UnitRows({ units }: { units: Unit[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      {[...units].sort((a, b) => a.identifier.localeCompare(b.identifier)).map((u) => (
        <div key={u.id} className="rounded-md border border-[color:var(--color-line-soft)] bg-white">
          <div className="flex flex-wrap items-center gap-2.5 px-2.5 py-2">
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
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
