'use client';

import Link from 'next/link';
import { memo, useEffect, useRef } from 'react';
import type { Unit } from '@/types/db';
import { STATUS_COLOR, STATUS_LABEL } from '@/types/db';
import { inr, sqft } from '@/lib/format';

/**
 * The selected floor's homes, as a list — the other end of the bidirectional
 * selection. Picking a row lights that unit's plate on the map; picking the
 * plate scrolls this list to it and opens it. Neither side is the source of
 * truth: the selected unit lives in ProjectMap's `view`, and both are views of
 * it.
 *
 * Deliberately low density. A buyer standing in front of this screen needs five
 * facts about a home — which one it is, what type, how big, how much, and
 * whether they can still have it. Everything else is one tap away on the unit
 * page, and a table of twelve columns would turn a showroom into a spreadsheet.
 */

interface Props {
  units: Unit[];
  selectedId: string | null;
  onSelect: (unit: Unit | null) => void;
  /** Hovering a row lights its plate too — the cheapest possible pointer feedback. */
  onHover?: (unitId: string | null) => void;
  floorLabel: string;
  floorCount: number;
  buildingLabel: string;
  projectSlug: string;
  /** Units with a shape on more than one floor. */
  duplexIds?: Set<string>;
  /**
   * The camera toggle lives HERE rather than in the map's control panel: that
   * panel is hidden on a phone in floor view (it would collide with this
   * sheet), which would strand the control on exactly the screens that need it.
   *
   * It is a CAMERA control, not a mode — the floor is drawn the same way at any
   * tilt. Pressed = looking straight down, which is how you read a plan against
   * the printed sheet; released = tilted, which is how you see that the floor is
   * ninety metres up.
   */
  topDown: boolean;
  onTopDown: () => void;
  /** Shown under the list when the level had to be drawn flat on the ground. */
  notice?: string;
}

function UnitRail({
  units, selectedId, onSelect, onHover, floorLabel, floorCount, buildingLabel,
  projectSlug, duplexIds, topDown, onTopDown, notice,
}: Props) {
  const listRef = useRef<HTMLUListElement>(null);

  // A pick made ON THE MAP has to become visible here, or the two halves stop
  // looking like one thing.
  useEffect(() => {
    if (!selectedId || !listRef.current) return;
    const row = listRef.current.querySelector<HTMLElement>(`[data-uid="${selectedId}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  const available = units.filter((u) => u.status === 'available').length;

  return (
    <aside
      className="panel absolute inset-x-3.5 bottom-3.5 z-40 flex max-h-[46dvh] flex-col overflow-hidden sm:inset-x-auto sm:right-3.5 sm:w-[250px] sm:max-h-[min(56dvh,470px)]"
      aria-label={`Homes on floor ${floorLabel}`}
    >
      <div className="flex items-center justify-between gap-2 px-2.5 pb-1.5 pt-2.5">
        <span className="hd truncate pl-0.5">{buildingLabel} · Floor {floorLabel}</span>
        <span className="flex shrink-0 items-center gap-1">
          <ToggleChip
            label="Look down"
            on={topDown}
            title={topDown
              ? 'Tilt back to see the floor at its real height in the tower'
              : 'Look straight down, north-up, to read the plan square'}
            onClick={onTopDown}
          />
        </span>
      </div>

      {notice && (
        <p className="border-t border-[color:var(--color-line-soft)] px-3 py-1.5 text-[10.5px] leading-snug text-[color:var(--color-muted)]">
          {notice}
        </p>
      )}

      {units.length === 0 ? (
        <p className="px-3 pb-3 text-[12px] leading-snug text-[color:var(--color-muted)]">
          No homes on this level.
        </p>
      ) : (
        <>
          <ul
            ref={listRef}
            className="m-0 min-h-0 list-none overflow-y-auto border-t border-[color:var(--color-line-soft)] p-1"
            onMouseLeave={() => onHover?.(null)}
          >
            {units.map((u) => {
              const on = u.id === selectedId;
              return (
                <li key={u.id}>
                  <button
                    type="button"
                    data-uid={u.id}
                    aria-pressed={on}
                    onClick={() => onSelect(on ? null : u)}
                    onMouseEnter={() => onHover?.(u.id)}
                    className={`map-row ${on ? 'is-on' : ''}`}
                  >
                    <i
                      className="block h-[7px] w-[7px] shrink-0 rounded-full"
                      style={{ background: STATUS_COLOR[u.status] }}
                    />
                    <span className="min-w-0">
                      <span className="mono block truncate text-[12.5px] font-semibold leading-tight">
                        {u.identifier}
                      </span>
                      <span className="block truncate text-[10.5px] leading-tight text-[color:var(--color-muted)]">
                        {u.type_label ?? (u.bedrooms ? `${u.bedrooms} BHK` : 'Home')}
                        {' · '}{sqft(u.area_sqft)}
                      </span>
                    </span>
                    <span className="mono shrink-0 text-right text-[11px] font-medium">
                      {Number(u.total_price) > 0 ? inr(u.total_price) : '—'}
                    </span>
                  </button>
                  {on && (
                    <div className="px-2 pb-2 pt-0.5">
                      <UnitSummary
                        unit={u}
                        floorLabel={floorLabel}
                        floorCount={floorCount}
                        duplex={duplexIds?.has(u.id)}
                        projectSlug={projectSlug}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="border-t border-[color:var(--color-line-soft)] px-3 py-1.5 text-[10px] text-[color:var(--color-faint)]">
            {available} of {units.length} available · level {floorLabel} of {floorCount}
          </p>
        </>
      )}
    </aside>
  );
}

export default memo(UnitRail);

/**
 * One home, said once. Shared by the rail's open row and the plotted-unit card
 * so the two can never drift into two different vocabularies for the same five
 * facts.
 */
export function UnitSummary({
  unit, floorLabel, floorCount, duplex, projectSlug, showIdentifier,
}: {
  unit: Unit;
  floorLabel?: string | null;
  floorCount?: number;
  duplex?: boolean;
  projectSlug: string;
  showIdentifier?: boolean;
}) {
  return (
    <div>
      {showIdentifier && (
        <div className="mono text-[15px] font-semibold tracking-tight">{unit.identifier}</div>
      )}
      <div
        className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold"
        style={{ color: STATUS_COLOR[unit.status] }}
      >
        <i className="block h-[7px] w-[7px] rounded-full" style={{ background: STATUS_COLOR[unit.status] }} />
        {STATUS_LABEL[unit.status]}
      </div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-[color:var(--color-line-soft)] pt-2 text-[11.5px]">
        <Row k="Type" v={unit.type_label ?? (unit.bedrooms ? `${unit.bedrooms} BHK` : '—')} />
        <Row k="Super built-up" v={sqft(unit.area_sqft)} />
        {unit.carpet_area_sqft ? <Row k="Carpet" v={sqft(unit.carpet_area_sqft)} /> : null}
        <Row k="Facing" v={unit.facing ?? '—'} />
        {floorLabel && floorCount ? <Row k="Floor" v={`${floorLabel} of ${floorCount}`} /> : null}
        <Row k="All-in" v={Number(unit.total_price) > 0 ? inr(unit.total_price) : '—'} />
      </dl>
      {duplex && (
        <p className="mt-1.5 text-[10.5px] font-semibold text-[color:var(--color-accent)]">
          Duplex — spans two floors
        </p>
      )}
      <Link
        href={`/${projectSlug}/${encodeURIComponent(unit.identifier)}`}
        className="btn mt-2.5 w-full"
      >
        View details
      </Link>
    </div>
  );
}

function ToggleChip({ label, on, title, onClick }: {
  label: string; on: boolean; title?: string; onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      title={title}
      className={`rounded-[5px] border px-2 py-[3px] text-[10.5px] font-medium tracking-[0.06em] uppercase ${
        on
          ? 'border-[color:var(--color-accent)] bg-[color:var(--color-accent-bg)] font-semibold text-[color:var(--color-accent)]'
          : 'border-transparent bg-[color:var(--color-paper-2)] text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]'
      }`}
    >
      {label}
    </button>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="text-[color:var(--color-muted)]">{k}</dt>
      <dd className="mono m-0 text-right font-medium">{v}</dd>
    </>
  );
}
