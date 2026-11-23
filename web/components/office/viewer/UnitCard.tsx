'use client';

import type { SceneFloor, SceneTower, SceneUnit } from '@/lib/office/scene';
import { OFFICE_STATUS_COLOR, OFFICE_STATUS_LABEL } from '@/lib/office/status';
import type { UnitPrivate } from '@/server/office/services/office-model.service';
import type { OfficeFitOut, OfficeUnitType } from '@/types/office';

const TYPE_LABEL: Record<OfficeUnitType, string> = {
  whole_floor: 'Whole floor', part_floor: 'Part floor', suite: 'Suite', open_seating: 'Open seating',
};
const FIT_OUT_LABEL: Record<OfficeFitOut, string> = {
  bare_shell: 'Bare shell', warm_shell: 'Warm shell', fitted: 'Fitted', managed: 'Managed',
};

const num = (n: number) => n.toLocaleString('en-IN');

function rent(u: SceneUnit): string | null {
  if (u.askingRent == null) return null;
  const per = u.askingRentBasis === 'per_seat_month' ? 'seat' : 'sq ft';
  return `₹${num(u.askingRent)}/${per}/month`;
}

/**
 * The selected unit. Public facts first; the "Staff only" block renders only
 * when the page passed lease-derived data for this unit (editors and above).
 */
export default function UnitCard({
  unit, floor, tower, staff,
}: {
  unit: SceneUnit;
  floor: SceneFloor;
  tower: SceneTower;
  staff: UnitPrivate | null;
}) {
  const r = rent(unit);
  const dot = unit.status === 'notice' ? 'var(--ov-notice)' : OFFICE_STATUS_COLOR[unit.status];
  return (
    <aside className="ov-panel ov-card" aria-live="polite">
      <div className="ov-id">{unit.identifier}</div>
      <div className="ov-st" style={{ color: OFFICE_STATUS_COLOR[unit.status] }}>
        <i className="ov-dot" style={{ background: dot }} />
        {OFFICE_STATUS_LABEL[unit.status]}
      </div>
      <dl>
        <dt>Type</dt><dd>{TYPE_LABEL[unit.unitType]}</dd>
        <dt>Area</dt><dd>{num(Math.round(unit.areaSqft))} sq ft</dd>
        <dt>Floor</dt><dd>{floor.label} · {tower.name}</dd>
        {unit.seatCapacity != null && (<><dt>Seats</dt><dd>{num(unit.seatCapacity)}</dd></>)}
        {unit.fitOut && (<><dt>Fit-out</dt><dd>{FIT_OUT_LABEL[unit.fitOut]}</dd></>)}
        {r && (<><dt>Asking rent</dt><dd>{r}</dd></>)}
        {unit.availableFrom && (<><dt>Available from</dt><dd>{unit.availableFrom}</dd></>)}
      </dl>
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
