'use client';

import type { SceneTower } from '@/lib/office/scene';
import { OFFICE_STATUS_COLOR, OFFICE_STATUS_LABEL, OFFICE_STATUSES } from '@/lib/office/status';

/**
 * Floors top to bottom, each with a bar split by status (available, reserved,
 * occupied, notice, blocked). Hovering a floor in the tower view highlights its
 * plate; clicking opens its plan.
 */
export default function FloorSelector({
  tower, currentFloorId, onPick, onHover,
}: {
  tower: SceneTower;
  currentFloorId: string | null;
  onPick: (floorId: string) => void;
  onHover: (floorId: string | null) => void;
}) {
  return (
    <aside className="ov-panel ov-floors" aria-label={`Floors of ${tower.name}`}>
      <div className="ov-cap">Floor</div>
      <div className="ov-fl-scroll" onMouseLeave={() => onHover(null)}>
        {tower.floors.map((f) => {
          const t = f.tally;
          const title = t.total
            ? OFFICE_STATUSES.filter((s) => t[s]).map((s) => `${t[s]} ${OFFICE_STATUS_LABEL[s].toLowerCase()}`).join(' · ')
            : 'No units yet';
          return (
            <button
              key={f.id}
              type="button"
              className="ov-fl"
              title={title}
              aria-current={f.id === currentFloorId ? 'true' : undefined}
              onClick={() => onPick(f.id)}
              onMouseEnter={() => onHover(f.id)}
              onFocus={() => onHover(f.id)}
            >
              <span>{f.label}</span>
              <span className="ov-bar" aria-hidden>
                {t.total > 0 && OFFICE_STATUSES.map((s) => t[s] > 0 && (
                  <i
                    key={s}
                    style={{
                      width: `${(t[s] / t.total) * 100}%`,
                      background: s === 'notice' ? 'var(--ov-notice)' : OFFICE_STATUS_COLOR[s],
                    }}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
