'use client';

import { useMemo, useState } from 'react';
import type { Landmark } from '@/types/db';
import { LandmarkIcon, landmarkIconLabel } from '@/lib/map/landmark-icons';
import { formatKm, formatMinutes, type Reach } from '@/lib/map/landmark-routing';

interface Props {
  landmarks: Landmark[];
  /** Driving distance/time by landmark id — empty while the first lookup runs. */
  reach: Map<string, Reach>;
  loading: boolean;
  activeId: string | null;
  /** null clears the drawn route. */
  onSelect: (landmark: Landmark | null) => void;
}

/**
 * "What's nearby" — the buyer-facing answer, not a legend. Sorted by driving
 * distance as soon as the distances land, so the top of the list is literally
 * the nearest school/metro/hospital. Picking a row draws that route.
 *
 * On a phone this is a bottom sheet that starts collapsed to a single bar and
 * closes itself again after a pick, so it never eats the map.
 */
export default function NearbyPanel({ landmarks, reach, loading, activeId, onSelect }: Props) {
  // null = the buyer hasn't touched it, so the breakpoint decides in CSS:
  // open on a desktop, collapsed on a phone. Reading the viewport in an effect
  // instead would render the wrong state on the server and visibly snap.
  const [open, setOpen] = useState<boolean | null>(null);
  const bodyClass = open === null ? 'hidden sm:block' : open ? 'block' : 'hidden';

  const ordered = useMemo(() => {
    const withReach = landmarks.map((l) => ({ landmark: l, reach: reach.get(l.id) }));
    return withReach.sort((a, b) => {
      const ak = a.reach?.km ?? Number.POSITIVE_INFINITY;
      const bk = b.reach?.km ?? Number.POSITIVE_INFINITY;
      return ak === bk ? a.landmark.name.localeCompare(b.landmark.name) : ak - bk;
    });
  }, [landmarks, reach]);

  const active = activeId ? landmarks.find((l) => l.id === activeId) ?? null : null;
  const anyApprox = ordered.some((r) => r.reach?.approx);

  // Nothing to say — render no chrome at all.
  if (landmarks.length === 0) return null;

  function pick(landmark: Landmark) {
    const next = landmark.id === activeId ? null : landmark;
    onSelect(next);
    if (next && window.innerWidth < 640) setOpen(false);
  }

  const activeReach = active ? reach.get(active.id) : undefined;

  return (
    // Phone: a bottom sheet held 40px off the edge so MapLibre's compact
    // attribution button stays visible under it. Desktop: a left rail below the
    // breadcrumb, clear of the project card on the right.
    <aside
      className="panel absolute inset-x-3.5 bottom-10 z-30 flex flex-col overflow-hidden sm:inset-x-auto sm:bottom-auto sm:left-3.5 sm:top-[62px] sm:w-[256px]"
      aria-label="Nearby landmarks"
    >
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((o) => (o === null ? window.innerWidth < 640 : !o))}
          aria-expanded={open ?? undefined}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="hd shrink-0">Nearby</span>
          <span className="mono min-w-0 flex-1 truncate text-[11px] text-[color:var(--color-muted)]">
            {open === false && active
              ? `${active.name}${activeReach ? ` · ${reachText(activeReach)}` : ''}`
              : `${landmarks.length} place${landmarks.length === 1 ? '' : 's'}`}
          </span>
          <svg
            width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
            className={`shrink-0 text-[color:var(--color-faint)] transition-transform ${
              open === null ? 'rotate-180 sm:rotate-0' : open ? '' : 'rotate-180'
            }`}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {active && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[color:var(--color-muted)] hover:bg-[color:var(--color-paper-2)] hover:text-[color:var(--color-ink)]"
          >
            Clear
          </button>
        )}
      </div>

      <div className={bodyClass}>
        <ul className="m-0 max-h-[38dvh] list-none overflow-y-auto border-t border-[color:var(--color-line-soft)] p-1 sm:max-h-[min(46dvh,340px)]">
          {ordered.map(({ landmark, reach: r }) => {
            const isActive = landmark.id === activeId;
            return (
              <li key={landmark.id}>
                <button
                  type="button"
                  onClick={() => pick(landmark)}
                  aria-pressed={isActive}
                  className={`flex w-full items-center gap-2.5 rounded-[6px] px-2 py-[7px] text-left ${
                    isActive
                      ? 'bg-[color:var(--color-accent-bg)]'
                      : 'hover:bg-[color:var(--color-paper-2)]'
                  }`}
                >
                  {landmark.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={landmark.image_url}
                      alt=""
                      className="h-[26px] w-[26px] shrink-0 rounded-[5px] object-cover"
                    />
                  ) : (
                    <span
                      className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-[5px] ${
                        isActive
                          ? 'bg-[color:var(--color-accent)] text-white'
                          : 'bg-[color:var(--color-paper-2)] text-[color:var(--color-ink-2)]'
                      }`}
                    >
                      <LandmarkIcon icon={landmark.icon} size={15} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium leading-tight">
                      {landmark.name}
                    </span>
                    <span className="block truncate text-[10.5px] leading-tight text-[color:var(--color-muted)]">
                      {landmarkIconLabel(landmark.icon)}
                    </span>
                  </span>
                  <span className="mono shrink-0 text-right text-[11px] leading-tight">
                    {loading && !r ? (
                      <span className="text-[color:var(--color-faint)]">…</span>
                    ) : r ? (
                      <>
                        <span className="block font-semibold">
                          {r.approx ? '~' : ''}{formatKm(r.km)}
                        </span>
                        <span className="block text-[10px] text-[color:var(--color-muted)]">
                          {formatMinutes(r.minutes) ?? 'straight line'}
                        </span>
                      </>
                    ) : (
                      <span className="text-[color:var(--color-faint)]">—</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-[color:var(--color-line-soft)] px-3 py-1.5 text-[10px] leading-snug text-[color:var(--color-faint)]">
          {anyApprox
            ? 'Straight-line distance where live routing is unavailable. Driving times are estimates.'
            : 'By road, from the project gate. Times are typical driving estimates.'}
        </p>
      </div>
    </aside>
  );
}

function reachText(r: Reach): string {
  const time = formatMinutes(r.minutes);
  return `${r.approx ? '~' : ''}${formatKm(r.km)}${time ? ` · ${time}` : ''}`;
}
