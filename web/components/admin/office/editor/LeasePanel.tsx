'use client';

import { useState } from 'react';
import { isCurrentLease } from '@/lib/office/status-advice';
import { safeAction } from '@/lib/office/safe-action';
import { deleteLeaseAction, endLeaseAction, saveLeaseAction } from '@/server/office/actions/office-leases.actions';
import type { OfficeLease, OfficeLeaseDocument, OfficeRentBasis } from '@/types/office';
import LeaseDocuments from './LeaseDocuments';

/**
 * A unit's leases (editors and above only — the page never loads them for
 * viewers). Current leases first, then past ones; history is kept: ending a
 * lease sets its end date (design E7). The seat check is in the database.
 */

type Form = {
  clientName: string; contactName: string; contactPhone: string; contactEmail: string; seats: string;
  startDate: string; endDate: string; lockInUntil: string; noticePeriodDays: string; noticeGivenOn: string;
  rentAmount: string; rentBasis: '' | OfficeRentBasis; depositAmount: string; notes: string;
};

const EMPTY: Form = {
  clientName: '', contactName: '', contactPhone: '', contactEmail: '', seats: '', startDate: '', endDate: '',
  lockInUntil: '', noticePeriodDays: '', noticeGivenOn: '', rentAmount: '', rentBasis: '', depositAmount: '', notes: '',
};

const fromLease = (l: OfficeLease): Form => ({
  clientName: l.client_name, contactName: l.contact_name ?? '', contactPhone: l.contact_phone ?? '',
  contactEmail: l.contact_email ?? '', seats: l.seats?.toString() ?? '', startDate: l.start_date ?? '',
  endDate: l.end_date ?? '', lockInUntil: l.lock_in_until ?? '', noticePeriodDays: l.notice_period_days?.toString() ?? '',
  noticeGivenOn: l.notice_given_on ?? '', rentAmount: l.rent_amount?.toString() ?? '', rentBasis: l.rent_basis ?? '',
  depositAmount: l.deposit_amount?.toString() ?? '', notes: l.notes ?? '',
});

const num = (s: string) => (s.trim() === '' ? null : Number(s));
const orNull = (s: string) => (s.trim() === '' ? null : s.trim());

export default function LeasePanel({
  projectId, companyId, unitId, seatCapacity, leases, documents, today, onSaved, onError,
}: {
  projectId: string;
  companyId: string;
  unitId: string;
  seatCapacity: number | null;
  leases: OfficeLease[];
  documents: OfficeLeaseDocument[];
  today: string;
  onSaved(msg: string): void;
  onError(msg: string): void;
}) {
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);

  const current = leases.filter((l) => isCurrentLease(l, today));
  const others = leases.filter((l) => !isCurrentLease(l, today))
    .sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? ''));
  const occupied = current.reduce((s, l) => s + (l.seats ?? 0), 0);

  async function go<T>(call: Promise<{ ok: true; data: T } | { ok: false; error: string }>, ok: string) {
    setBusy(true);
    const r = await safeAction(call);
    setBusy(false);
    if (r.ok) onSaved(ok); else onError(r.error);
    return r.ok;
  }

  async function save() {
    const ok = await go(saveLeaseAction({
      projectId, unitId, leaseId: editing === 'new' || editing === null ? undefined : editing,
      clientName: form.clientName, contactName: form.contactName, contactPhone: form.contactPhone,
      contactEmail: form.contactEmail, seats: num(form.seats), startDate: orNull(form.startDate),
      endDate: orNull(form.endDate), lockInUntil: orNull(form.lockInUntil), noticePeriodDays: num(form.noticePeriodDays),
      noticeGivenOn: orNull(form.noticeGivenOn), rentAmount: num(form.rentAmount),
      rentBasis: form.rentBasis || null, depositAmount: num(form.depositAmount), notes: form.notes,
    }), 'Lease saved.');
    if (ok) setEditing(null);
  }

  const field = (key: keyof Form, label: string, type = 'text') => (
    <label key={key} className="flex flex-col gap-1">
      <span className="pj-micro">{label}</span>
      <input className="pj-field" type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );

  const row = (l: OfficeLease, isCurrent: boolean) => (
    <div key={l.id} className="flex flex-col gap-2 border-b border-[color:var(--pj-line)] py-2">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-semibold">{l.client_name}</span>
        <span className="pj-micro">
          {l.seats ?? '—'} seats · {l.start_date ?? 'no start'} → {l.end_date ?? 'open'}
          {l.notice_given_on ? ` · notice ${l.notice_given_on}` : ''}{isCurrent ? '' : ' · past or future'}
        </span>
      </div>
      <div className="oe-row">
        <button type="button" className="pj-btn pj-btn-sm" onClick={() => { setEditing(l.id); setForm(fromLease(l)); }}>Edit</button>
        {isCurrent && !l.end_date && (
          <button type="button" className="pj-btn pj-btn-sm pj-btn-quiet" disabled={busy}
            onClick={() => go(endLeaseAction({ projectId, leaseId: l.id, endDate: today }), 'Lease ended today.')}>
            End today
          </button>
        )}
        {confirm === l.id ? (
          <button type="button" className="pj-btn pj-btn-sm pj-btn-danger" disabled={busy}
            onClick={async () => { await go(deleteLeaseAction({ projectId, leaseId: l.id }), 'Lease deleted.'); setConfirm(null); }}>
            Delete this lease and its history
          </button>
        ) : (
          <button type="button" className="pj-btn pj-btn-sm pj-btn-quiet" onClick={() => setConfirm(l.id)}>Delete…</button>
        )}
      </div>
      <LeaseDocuments projectId={projectId} companyId={companyId} leaseId={l.id}
        documents={documents.filter((d) => d.lease_id === l.id)} onSaved={onSaved} onError={onError} />
    </div>
  );

  return (
    <section className="oe-section">
      <h3 className="pj-h3">Leases</h3>
      <p className="pj-micro">
        Seats occupied: <span className="pj-num">{occupied}</span>{seatCapacity !== null ? ` of ${seatCapacity}` : ''} (from current leases)
      </p>
      {current.map((l) => row(l, true))}
      {others.length > 0 && <span className="pj-label mt-2">Past and future</span>}
      {others.map((l) => row(l, false))}

      {editing ? (
        <div className="flex flex-col gap-2">
          <h4 className="pj-label">{editing === 'new' ? 'New lease' : 'Edit lease'}</h4>
          {field('clientName', 'Client')}
          <div className="grid grid-cols-2 gap-2">
            {field('contactName', 'Contact name')}
            {field('contactPhone', 'Contact phone')}
          </div>
          {field('contactEmail', 'Contact email', 'email')}
          <div className="grid grid-cols-2 gap-2">
            {field('seats', 'Seats')}
            {field('noticePeriodDays', 'Notice period (days)')}
            {field('startDate', 'Start', 'date')}
            {field('endDate', 'End', 'date')}
            {field('lockInUntil', 'Lock-in until', 'date')}
            {field('noticeGivenOn', 'Notice given on', 'date')}
            {field('rentAmount', 'Rent')}
            <label className="flex flex-col gap-1"><span className="pj-micro">Rent basis</span>
              <select className="pj-field" value={form.rentBasis} onChange={(e) => setForm({ ...form, rentBasis: e.target.value as Form['rentBasis'] })}>
                <option value="">—</option>
                <option value="per_seat_month">Per seat per month</option>
                <option value="per_sqft_month">Per sq ft per month</option>
              </select></label>
            {field('depositAmount', 'Deposit')}
          </div>
          <label className="flex flex-col gap-1"><span className="pj-micro">Notes</span>
            <textarea className="pj-field" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          <div className="oe-row">
            <button type="button" className="pj-btn" disabled={busy} onClick={() => void save()}>Save lease</button>
            <button type="button" className="pj-btn pj-btn-quiet" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div><button type="button" className="pj-btn pj-btn-sm" onClick={() => { setEditing('new'); setForm({ ...EMPTY, startDate: today }); }}>Add a lease</button></div>
      )}
    </section>
  );
}
