'use client';

import type { RefObject } from 'react';
import { floorSummary, rentFromLabel } from '@/lib/office/floor-summary';
import { OFFICE_STATUS_COLOR, OFFICE_STATUS_LABEL } from '@/lib/office/status';
import type { FloorHover } from './useFloorHover';

const num = (n: number) => n.toLocaleString('en-IN');

/**
 * Floor details beside the pointer while it rests on a floor of the model
 * (hover details, Dec 2026). Public facts only, taken from the scene. It never
 * takes the pointer (`pointer-events: none`), so it cannot block a click or a
 * drag, and it is hidden from assistive tech: the floor list on the right
 * carries the same counts for keyboard and screen-reader users.
 */
export default function FloorHoverCard({
  hover, cardRef, hint,
}: {
  hover: FloorHover;
  cardRef: RefObject<HTMLDivElement | null>;
  /** What a click on this floor does, e.g. "Click to open the floor plan". */
  hint: string;
}) {
  const { tower, floor } = hover;
  const s = floorSummary(floor);
  return (
    <div ref={cardRef} className="ov-hover" aria-hidden>
      <div className="ov-hover-id">Floor {floor.label}</div>
      <div className="ov-hover-sub">{tower.name}</div>
      {s.total === 0 ? (
        <p className="ov-hover-none">No units on this floor yet.</p>
      ) : (
        <>
          <ul className="ov-hover-st">
            {s.counts.map(({ status, count }) => (
              <li key={status}>
                <i className="ov-dot" style={{ background: status === 'notice' ? 'var(--ov-notice)' : OFFICE_STATUS_COLOR[status] }} />
                <span>{OFFICE_STATUS_LABEL[status]}</span>
                <b>{num(count)}</b>
              </li>
            ))}
          </ul>
          <dl>
            <dt>Units</dt><dd>{num(s.total)}</dd>
            <dt>Floor area</dt><dd>{num(s.totalSqft)} sq ft</dd>
            {s.availableUnits > 0 && (<><dt>Available</dt><dd>{num(s.availableSqft)} sq ft</dd></>)}
            {s.rentFrom && (<><dt>Rent from</dt><dd>{rentFromLabel(s.rentFrom)}</dd></>)}
          </dl>
        </>
      )}
      <p className="ov-hover-hint">{hint}</p>
    </div>
  );
}
