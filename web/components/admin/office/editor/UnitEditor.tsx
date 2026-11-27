'use client';

import { useState } from 'react';
import type { Advice } from '@/lib/office/status-advice';
import { OFFICE_STATUS_LABEL, OFFICE_STATUSES } from '@/lib/office/status';
import { safeAction } from '@/lib/office/safe-action';
import {
  deleteUnitAction, renameUnitAction, saveUnitDetailsAction, setUnitStatusAction,
} from '@/server/office/actions/office-units.actions';
import type { Unit } from '@/types/db';
import type { OfficeFitOut, OfficeRentBasis, OfficeStatus, OfficeUnit, OfficeUnitType } from '@/types/office';

/**
 * One unit: name, status (viewers and up), details, area (drawn vs typed —
 * design E9), shape save and delete (editors). The status suggestion comes from
 * the leases, so only editors see it (they are the ones who can see leases).
 */

const TYPES: [OfficeUnitType, string][] = [
  ['whole_floor', 'Whole floor'], ['part_floor', 'Part floor'], ['suite', 'Suite'], ['open_seating', 'Open seating'],
];
const FIT_OUTS: [OfficeFitOut, string][] = [
  ['bare_shell', 'Bare shell'], ['warm_shell', 'Warm shell'], ['fitted', 'Fitted'], ['managed', 'Managed'],
];

const str = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
const num = (s: string) => (s.trim() === '' ? null : Number(s));

export default function UnitEditor({
  projectId, unit, office, nn, drawnAreaSqft, shapeEdited, advice, canEdit, canSetStatus,
  onStartEdit, onSaveShape, onSaved, onError,
}: {
  projectId: string;
  unit: Unit;
  office: OfficeUnit | undefined;
  /** The editable NN part of the name. */
  nn: string;
  drawnAreaSqft: number;
  shapeEdited: boolean;
  advice: Advice;
  canEdit: boolean;
  canSetStatus: boolean;
  onStartEdit(): void;
  onSaveShape(): Promise<void>;
  onSaved(msg: string, deleted?: boolean): void;
  onError(msg: string): void;
}) {
  const [f, setF] = useState({
    nn,
    unitType: office?.unit_type ?? 'suite',
    seats: str(office?.seat_capacity), cabins: str(office?.cabins), rooms: str(office?.meeting_rooms),
    fitOut: (office?.fit_out ?? '') as '' | OfficeFitOut,
    rent: str(office?.asking_rent), basis: (office?.asking_rent_basis ?? '') as '' | OfficeRentBasis,
    deposit: str(office?.asking_deposit), from: office?.available_from ?? '',
    typed: office?.area_is_typed ? str(Number(unit.area_sqft)) : '',
  });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const status = office?.office_status ?? 'available';

  async function go<T>(call: Promise<{ ok: true; data: T } | { ok: false; error: string }>, ok: string, deleted = false) {
    setBusy(true);
    const r = await safeAction(call);
    setBusy(false);
    if (r.ok) onSaved(ok, deleted); else onError(r.error);
    return r.ok;
  }

  const setStatus = (s: OfficeStatus) => go(setUnitStatusAction({ projectId, unitId: unit.id, status: s }), `Status set to ${OFFICE_STATUS_LABEL[s]}.`);

  async function saveDetails() {
    if (f.nn.trim().toUpperCase() !== nn.toUpperCase()) {
      const ok = await go(renameUnitAction({ projectId, unitId: unit.id, nn: f.nn }), 'Unit renamed.');
      if (!ok) return;
    }
    await go(saveUnitDetailsAction({
      projectId, unitId: unit.id, unitType: f.unitType, seatCapacity: num(f.seats), cabins: num(f.cabins),
      meetingRooms: num(f.rooms), fitOut: f.fitOut || null, askingRent: num(f.rent), askingRentBasis: f.basis || null,
      askingDeposit: num(f.deposit), availableFrom: f.from || null, typedAreaSqft: num(f.typed),
    }), 'Unit saved.');
  }

  const input = (key: keyof typeof f, label: string, type = 'text', inputMode?: 'numeric' | 'decimal') => (
    <label key={key} className="flex flex-col gap-1">
      <span className="pj-micro">{label}</span>
      <input className="pj-field" type={type} inputMode={inputMode} disabled={!canEdit} value={f[key] as string}
        onChange={(e) => setF({ ...f, [key]: e.target.value })} />
    </label>
  );

  return (
    <section className="oe-section">
      <h3 className="pj-h3">{unit.identifier}</h3>

      <label className="flex flex-col gap-1">
        <span className="pj-label">Status</span>
        <select className="pj-field" disabled={!canSetStatus || busy} value={status} onChange={(e) => void setStatus(e.target.value as OfficeStatus)}>
          {OFFICE_STATUSES.map((s) => <option key={s} value={s}>{OFFICE_STATUS_LABEL[s]}</option>)}
        </select>
      </label>
      {canEdit && advice && (
        <p className={advice.mismatch ? 'pj-alert-t oe-msg' : 'pj-micro'}>
          {advice.reason}{' '}
          <button type="button" className="pj-link" disabled={busy} onClick={() => void setStatus(advice.suggest)}>
            Mark {OFFICE_STATUS_LABEL[advice.suggest].toLowerCase()}
          </button>
        </p>
      )}

      <p className="pj-micro">
        Area shown: <span className="pj-num">{Math.round(Number(unit.area_sqft)).toLocaleString('en-IN')}</span> sq ft
        {office?.area_is_typed ? ' (typed)' : ' (drawn)'} · drawn {Math.round(drawnAreaSqft).toLocaleString('en-IN')} sq ft
      </p>

      {canEdit && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {input('nn', 'Unit number (NN)')}
            <label className="flex flex-col gap-1"><span className="pj-micro">Type</span>
              <select className="pj-field" value={f.unitType} onChange={(e) => setF({ ...f, unitType: e.target.value as OfficeUnitType })}>
                {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></label>
            {input('seats', 'Seat capacity')}
            {input('cabins', 'Cabins')}
            {input('rooms', 'Meeting rooms')}
            <label className="flex flex-col gap-1"><span className="pj-micro">Fit-out</span>
              <select className="pj-field" value={f.fitOut} onChange={(e) => setF({ ...f, fitOut: e.target.value as '' | OfficeFitOut })}>
                <option value="">—</option>
                {FIT_OUTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></label>
            {input('rent', 'Asking rent')}
            <label className="flex flex-col gap-1"><span className="pj-micro">Rent basis</span>
              <select className="pj-field" value={f.basis} onChange={(e) => setF({ ...f, basis: e.target.value as '' | OfficeRentBasis })}>
                <option value="">—</option>
                <option value="per_seat_month">Per seat per month</option>
                <option value="per_sqft_month">Per sq ft per month</option>
              </select></label>
            {input('deposit', 'Asking deposit (months of rent)', 'text', 'numeric')}
            {input('from', 'Available from', 'date')}
          </div>
          <div className="oe-row">
            <label className="flex flex-col gap-1"><span className="pj-micro">Chargeable area (sq ft) — blank uses the drawn area</span>
              <input className="pj-field" inputMode="decimal" value={f.typed} onChange={(e) => setF({ ...f, typed: e.target.value })} /></label>
            {f.typed && <button type="button" className="pj-btn pj-btn-sm pj-btn-quiet" onClick={() => setF({ ...f, typed: '' })}>Use drawn</button>}
          </div>
          <div className="oe-row">
            <button type="button" className="pj-btn" disabled={busy} onClick={() => void saveDetails()}>Save unit</button>
            {shapeEdited ? (
              <button type="button" className="pj-btn" disabled={busy} onClick={() => void onSaveShape()}>Save shape</button>
            ) : (
              <button type="button" className="pj-btn pj-btn-sm pj-btn-quiet" onClick={onStartEdit}>Edit corners</button>
            )}
          </div>
          {confirm ? (
            <div className="oe-row">
              <button type="button" className="pj-btn pj-btn-danger" disabled={busy}
                onClick={async () => {
                  await go(deleteUnitAction({ projectId, unitId: unit.id }), 'Unit deleted.', true);
                  setConfirm(false); // a refused delete must not leave the red button armed
                }}>
                Delete {unit.identifier}
              </button>
              <button type="button" className="pj-btn pj-btn-quiet" onClick={() => setConfirm(false)}>Keep it</button>
            </div>
          ) : (
            <div><button type="button" className="pj-btn pj-btn-quiet" onClick={() => setConfirm(true)}>Delete unit…</button></div>
          )}
        </>
      )}
    </section>
  );
}
