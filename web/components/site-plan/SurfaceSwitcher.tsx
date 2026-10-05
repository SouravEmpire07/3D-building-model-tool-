'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { STATUS_COLOR } from '@/types/db';
import type { UnitStatus } from '@/types/db';
import { buildingLabel, type FloorSurface, type Surface } from './types';

/**
 * The site plan, then each sellable building's floors — bottom-up, like a
 * real elevator panel, so picking a tower and riding to a floor feels like
 * moving through the building rather than choosing from a dropdown.
 *
 * Renders nothing when there is only one surface (nothing to switch between).
 */

export interface SurfaceCounts {
  total: number;
  available: number;
  byStatus: Partial<Record<UnitStatus, number>>;
}

const STATUS_ORDER: UnitStatus[] = ['available', 'negotiation', 'booked', 'sold', 'blocked'];

interface Props {
  surfaces: Surface[];
  activeId: string;
  counts: Map<string, SurfaceCounts>;
  onChange: (id: string) => void;
  isMobile: boolean;
}

function SurfaceSwitcher({ surfaces, activeId, counts, onChange, isMobile }: Props) {
  const site = surfaces.find((s) => s.kind === 'site') ?? null;

  const buildingGroups = useMemo(() => {
    const map = new Map<string, { key: string; label: string; floors: FloorSurface[] }>();
    for (const s of surfaces) {
      if (s.kind !== 'floor') continue;
      if (!map.has(s.building.id)) {
        map.set(s.building.id, { key: s.building.id, label: buildingLabel(s.building), floors: [] });
      }
      map.get(s.building.id)!.floors.push(s);
    }
    return [...map.values()];
  }, [surfaces]);

  // Remember the last floor visited per building so re-entering a tower
  // resumes where the buyer left off instead of always resetting to floor 1.
  const lastFloorRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    const g = buildingGroups.find((grp) => grp.floors.some((f) => f.id === activeId));
    if (g) lastFloorRef.current.set(g.key, activeId);
  }, [activeId, buildingGroups]);

  if (surfaces.length <= 1) return null;

  const activeGroup = buildingGroups.find((g) => g.floors.some((f) => f.id === activeId)) ?? null;

  return (
    <div className="flex min-w-0 max-w-full flex-col items-start gap-2">
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="plan-glass plan-scroll pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto p-1.5"
      >
        {site && (
          <SwitchPill
            label={site.label}
            active={activeId === site.id}
            onClick={() => onChange(site.id)}
            counts={counts.get(site.id)}
          />
        )}
        {buildingGroups.map((g) => {
          const activeInGroup = g.floors.some((f) => f.id === activeId);
          return (
            <SwitchPill
              key={g.key}
              label={g.label}
              active={activeInGroup}
              onClick={() => {
                if (activeInGroup) return;
                const remembered = lastFloorRef.current.get(g.key);
                onChange(remembered ?? g.floors[0].id);
              }}
              counts={aggregateCounts(g.floors, counts)}
            />
          );
        })}
      </div>

      {activeGroup && activeGroup.floors.length > 1 && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`plan-glass plan-scroll pointer-events-auto flex gap-1 p-1.5 ${
            isMobile
              ? 'max-w-full flex-row overflow-x-auto'
              : 'max-h-[min(56vh,420px)] flex-col-reverse overflow-y-auto'
          }`}
        >
          {activeGroup.floors.map((f) => (
            <FloorButton
              key={f.id}
              label={f.floor.label}
              active={f.id === activeId}
              hasPlan={Boolean(f.imageUrl)}
              onClick={() => onChange(f.id)}
              counts={counts.get(f.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function aggregateCounts(
  floors: FloorSurface[],
  counts: Map<string, SurfaceCounts>,
): SurfaceCounts | undefined {
  let total = 0;
  let available = 0;
  const byStatus: Partial<Record<UnitStatus, number>> = {};
  for (const f of floors) {
    const c = counts.get(f.id);
    if (!c) continue;
    total += c.total;
    available += c.available;
    for (const s of STATUS_ORDER) byStatus[s] = (byStatus[s] ?? 0) + (c.byStatus[s] ?? 0);
  }
  return total > 0 ? { total, available, byStatus } : undefined;
}

function StatusBar({ counts }: { counts?: SurfaceCounts }) {
  if (!counts || counts.total === 0) return null;
  return (
    <span className="flex h-[4px] w-full overflow-hidden rounded-sm bg-[rgba(255,255,255,0.16)]">
      {STATUS_ORDER.map((s) =>
        counts.byStatus[s] ? (
          <i
            key={s}
            className="block h-full"
            style={{ width: `${(counts.byStatus[s]! / counts.total) * 100}%`, background: STATUS_COLOR[s] }}
          />
        ) : null,
      )}
    </span>
  );
}

function SwitchPill({
  label, active, onClick, counts,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  counts?: SurfaceCounts;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="plan-btn flex shrink-0 flex-col items-start gap-1 px-2.5 py-1.5 text-left"
    >
      <span className="whitespace-nowrap text-[12.5px] font-medium tracking-[0.02em]">{label}</span>
      {counts && (
        <span className="mono w-full text-[10px] plan-dim">
          {counts.available} of {counts.total} available
        </span>
      )}
    </button>
  );
}

function FloorButton({
  label, active, hasPlan, onClick, counts,
}: {
  label: string;
  active: boolean;
  /** Floors whose plan isn't published are dimmed, so the rail warns first. */
  hasPlan: boolean;
  onClick: () => void;
  counts?: SurfaceCounts;
}) {
  const title = hasPlan
    ? (counts ? `${counts.available} of ${counts.total} available` : undefined)
    : 'Plan not available yet';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className="plan-btn mono flex shrink-0 flex-col items-center gap-1 px-2 py-1 text-[11.5px] font-medium"
      style={{ minWidth: 34, opacity: hasPlan ? 1 : 0.42 }}
    >
      {label}
      <span className="block w-full" style={{ minWidth: 24 }}><StatusBar counts={counts} /></span>
    </button>
  );
}

export default memo(SurfaceSwitcher);
