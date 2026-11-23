'use client';

import { OFFICE_STATUS_COLOR, OFFICE_STATUS_LABEL, OFFICE_STATUSES } from '@/lib/office/status';

/** Status key for the floor plan. "Notice given" shows the same hatch as the plan. */
export default function Legend() {
  return (
    <div className="ov-panel ov-legend" aria-label="Status colours">
      {OFFICE_STATUSES.map((s) => (
        <span key={s}>
          <i className="ov-dot" style={{ background: s === 'notice' ? 'var(--ov-notice)' : OFFICE_STATUS_COLOR[s] }} />
          {OFFICE_STATUS_LABEL[s]}
        </span>
      ))}
    </div>
  );
}
