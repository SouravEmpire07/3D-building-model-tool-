'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import EnquiryForm from '@/components/unit/EnquiryForm';
import { cardEnquiryMode, depositLabel } from '@/lib/office/public-unit';
import { safeAction } from '@/lib/office/safe-action';
import { setUnitStatusAction } from '@/server/office/actions/office-units.actions';
import type { SceneFloor, SceneTower, SceneUnit } from '@/lib/office/scene';
import { OFFICE_STATUS_COLOR, OFFICE_STATUS_LABEL, OFFICE_STATUSES } from '@/lib/office/status';
import type { UnitPrivate } from '@/server/office/services/office-model.service';
import type { OfficeFitOut, OfficeStatus, OfficeUnitType } from '@/types/office';

const TYPE_LABEL: Record<OfficeUnitType, string> = {
  whole_floor: 'Whole floor', part_floor: 'Part floor', suite: 'Suite', open_seating: 'Open seating',
};
const FIT_OUT_LABEL: Record<OfficeFitOut, string> = {
  bare_shell: 'Bare shell', warm_shell: 'Warm shell', fitted: 'Fitted', managed: 'Managed',
};

/** Public page only: who an enquiry from this card is for. */
export type CardEnquiry = { companyId: string; projectId: string };

const num = (n: number) => n.toLocaleString('en-IN');

function rent(u: SceneUnit): string | null {
  if (u.askingRent == null) return null;
  const per = u.askingRentBasis === 'per_seat_month' ? 'seat' : 'sq ft';
  return `₹${num(u.askingRent)}/${per}/month`;
}

/**
 * The selected unit. Public facts first; the "Staff only" block renders only
 * when the page passed lease-derived data for this unit (editors and above).
 * On staff pages a status menu lets viewers and up change the status (design
 * E2); editors also see the lease-based suggestion. The public page passes no
 * projectId, so it never shows either. The public page passes `enquiry`
 * instead: open units (available / notice given, P7) get an enquiry form.
 */
export default function UnitCard({
  unit, floor, tower, staff, projectId = null, canSetStatus = false, enquiry = null,
}: {
  unit: SceneUnit;
  floor: SceneFloor;
  tower: SceneTower;
  staff: UnitPrivate | null;
  projectId?: string | null;
  canSetStatus?: boolean;
  enquiry?: CardEnquiry | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const deposit = depositLabel(unit.askingDeposit);
  const [error, setError] = useState<string | null>(null);
  const r = rent(unit);
  const canChange = canSetStatus && !!projectId;

  async function setStatus(status: OfficeStatus) {
    if (!projectId) return;
    setBusy(true);
    setError(null);
    const res = await safeAction(setUnitStatusAction({ projectId, unitId: unit.id, status }));
    setBusy(false);
    if (res.ok) router.refresh(); else setError(res.error);
  }
  const dot = unit.status === 'notice' ? 'var(--ov-notice)' : OFFICE_STATUS_COLOR[unit.status];
  return (
    <aside className={`ov-panel ov-card${asking ? ' ov-card-wide' : ''}`} aria-live="polite">
      <div className="ov-id">{unit.identifier}</div>
      <div className="ov-st" style={{ color: OFFICE_STATUS_COLOR[unit.status] }}>
        <i className="ov-dot" style={{ background: dot }} />
        {OFFICE_STATUS_LABEL[unit.status]}
      </div>
      {canChange && (
        <label className="ov-status">
          <span>Change status</span>
          <select value={unit.status} disabled={busy} onChange={(e) => void setStatus(e.target.value as OfficeStatus)}>
            {OFFICE_STATUSES.map((s) => <option key={s} value={s}>{OFFICE_STATUS_LABEL[s]}</option>)}
          </select>
        </label>
      )}
      {canChange && staff?.advice && (
        <p className="ov-advice">
          {staff.advice.reason}{' '}
          <button type="button" disabled={busy} onClick={() => void setStatus(staff.advice!.suggest)}>
            Mark {OFFICE_STATUS_LABEL[staff.advice.suggest].toLowerCase()}
          </button>
        </p>
      )}
      {error && <p className="ov-advice" role="alert">{error}</p>}
      <dl>
        <dt>Type</dt><dd>{TYPE_LABEL[unit.unitType]}</dd>
        <dt>Area</dt><dd>{num(Math.round(unit.areaSqft))} sq ft</dd>
        <dt>Floor</dt><dd>{floor.label} · {tower.name}</dd>
        {unit.seatCapacity != null && (<><dt>Seats</dt><dd>{num(unit.seatCapacity)}</dd></>)}
        {unit.fitOut && (<><dt>Fit-out</dt><dd>{FIT_OUT_LABEL[unit.fitOut]}</dd></>)}
        {r && (<><dt>Asking rent</dt><dd>{r}</dd></>)}
        {deposit && (<><dt>Asking deposit</dt><dd>{deposit}</dd></>)}
        {unit.availableFrom && (<><dt>Available from</dt><dd>{unit.availableFrom}</dd></>)}
      </dl>
      {enquiry && (() => {
        const mode = cardEnquiryMode(unit.status, asking);
        if (mode === 'button') return <button type="button" className="ov-cta" onClick={() => setAsking(true)}>Enquire about this unit</button>;
        if (mode === 'closed') return <p className="ov-closed">Not open for enquiries right now.</p>;
        return (
          <div className="ov-enquiry">
            {mode === 'form-closed' && <p className="ov-closed" role="status">This unit is no longer open for enquiries.</p>}
            <EnquiryForm companyId={enquiry.companyId} projectId={enquiry.projectId} unitId={unit.id} unitIdentifier={unit.identifier} disabled={mode === 'form-closed'} />
            <button type="button" className="ov-link" onClick={() => setAsking(false)}>Close</button>
          </div>
        );
      })()}
      {staff && (
        <div className="ov-staff">
          <div className="ov-staff-cap">Staff only</div>
          <dl>
            <dt>Clients</dt><dd>{staff.clients.join(', ') || '—'}</dd>
            <dt>Seats occupied</dt>
            <dd>{num(staff.seatsOccupied)}{unit.seatCapacity != null ? ` / ${num(unit.seatCapacity)}` : ''}</dd>
          </dl>
        </div>
      )}
    </aside>
  );
}
