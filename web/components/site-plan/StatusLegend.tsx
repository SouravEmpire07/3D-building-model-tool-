'use client';

import { memo } from 'react';
import { STATUS_COLOR, STATUS_LABEL } from '@/types/db';
import type { UnitStatus } from '@/types/db';
import type { SurfaceCounts } from './SurfaceSwitcher';

/**
 * The permanent key to the five status colours.
 *
 * The colours ARE the product's language on this screen, so they cannot live
 * only inside a collapsed filter panel. Two rules keep it honest and quiet:
 *
 *  - only statuses that actually occur on the surface on screen are listed, so
 *    the key never explains a colour the buyer cannot see;
 *  - each entry is also the filter for that status (click to isolate, click
 *    again to clear), so the legend earns its space instead of just sitting
 *    there. It writes the same `filters.status` the FilterBar does, so the two
 *    can never disagree.
 *
 * Colours and labels come from STATUS_COLOR / STATUS_LABEL — never restated.
 */

const ORDER: UnitStatus[] = ['available', 'negotiation', 'booked', 'sold', 'blocked'];

interface Props {
  /** Counts for the surface currently on screen. */
  counts?: SurfaceCounts;
  /** 'all' | UnitStatus — the live status filter. */
  value: string;
  onChange: (next: string) => void;
  isMobile: boolean;
}

function StatusLegend({ counts, value, onChange, isMobile }: Props) {
  if (!counts || counts.total === 0) return null;
  const present = ORDER.filter((s) => (counts.byStatus[s] ?? 0) > 0);
  if (present.length === 0) return null;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="plan-glass plan-scroll pointer-events-auto flex min-w-0 max-w-full items-center gap-1 overflow-x-auto p-1.5"
      role="group"
      aria-label="Availability key"
    >
      {present.map((s) => {
        const n = counts.byStatus[s]!;
        const on = value === s;
        return (
          <button
            key={s}
            type="button"
            aria-pressed={on}
            aria-label={`${STATUS_LABEL[s]} — ${n} ${n === 1 ? 'unit' : 'units'}`}
            onClick={() => onChange(on ? 'all' : s)}
            className="plan-chip shrink-0 whitespace-nowrap px-2.5 py-1.5 text-[11.5px] font-medium"
          >
            <span
              className="block h-[8px] w-[8px] shrink-0 rounded-full"
              style={{ background: STATUS_COLOR[s], boxShadow: `0 0 0 3px ${STATUS_COLOR[s]}22` }}
            />
            {STATUS_LABEL[s]}
            {!isMobile && (
              <span className="mono text-[11px] text-[rgba(255,255,255,0.5)]">{n}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default memo(StatusLegend);
