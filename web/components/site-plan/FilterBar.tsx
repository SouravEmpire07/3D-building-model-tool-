'use client';

import { memo, useState } from 'react';
import { FACINGS, STATUS_COLOR, STATUS_LABEL, UNIT_STATUSES } from '@/types/db';
import type { UnitStatus } from '@/types/db';
import {
  areaBucketLabel, formatPriceShort, isAnyFilterActive,
  type FilterFacets, type ViewerFilters,
} from './types';

/**
 * Status / bedrooms / type / facing / area band / price. Chips instead of
 * dropdowns-in-a-popover: bigger touch targets, no nested-popover z-index
 * problems, and it reads at a glance which filters are live.
 *
 * Filtered-out units DIM on the plan rather than disappear (SitePlanViewer's
 * job); this bar only carries state + shows counts.
 */

interface Props {
  facets: FilterFacets;
  filters: ViewerFilters;
  onChange: (next: ViewerFilters) => void;
  /** Units matching the filters on the surface currently on screen. */
  visibleCount: number;
  /** Units on the surface currently on screen, before filtering. */
  surfaceTotal: number;
  isMobile: boolean;
}

function FilterBar({ facets, filters, onChange, visibleCount, surfaceTotal, isMobile }: Props) {
  const [open, setOpen] = useState(false);
  const active = isAnyFilterActive(filters, facets.priceCeil);

  const set = <K extends keyof ViewerFilters>(key: K, value: ViewerFilters[K]) =>
    onChange({ ...filters, [key]: value });

  const reset = () =>
    onChange({ status: 'all', bedrooms: 'all', type: 'all', facing: 'all', area: 'all', price: [0, Infinity] });

  return (
    <div className="relative flex flex-col items-end gap-2">
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="plan-glass pointer-events-auto flex items-center gap-1 p-1.5"
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label="Filters"
          className="plan-btn flex items-center gap-1.5 px-2.5 py-1.5 text-[10.5px] font-medium uppercase tracking-[0.18em]"
        >
          {isMobile ? (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M2 4h12M4.5 8h7M6.5 12h3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          ) : (
            'Filters'
          )}
          {active && <span className="block h-[5px] w-[5px] rounded-full bg-[color:var(--color-accent-2)]" />}
        </button>
        <span className="mono shrink-0 whitespace-nowrap px-1 text-[11px] plan-dim">
          <b className="plan-strong font-semibold">{visibleCount}</b>/{surfaceTotal}
        </span>
      </div>

      {open && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="plan-glass plan-glass-strong plan-scroll pointer-events-auto absolute right-0 top-[calc(100%+8px)] flex w-[min(84vw,300px)] flex-col gap-3.5 p-3.5"
          style={{ maxHeight: isMobile ? '58dvh' : '68vh', overflowY: 'auto' }}
        >
          <ChipGroup label="Status">
            <Chip active={filters.status === 'all'} onClick={() => set('status', 'all')}>All</Chip>
            {UNIT_STATUSES.map((s) => (
              <Chip key={s} active={filters.status === s} onClick={() => set('status', s)} dot={STATUS_COLOR[s]}>
                {STATUS_LABEL[s]}
              </Chip>
            ))}
          </ChipGroup>

          {facets.bedrooms.length > 0 && (
            <ChipGroup label="Bedrooms">
              <Chip active={filters.bedrooms === 'all'} onClick={() => set('bedrooms', 'all')}>All</Chip>
              {facets.bedrooms.map((b) => (
                <Chip key={b} active={filters.bedrooms === b} onClick={() => set('bedrooms', b)}>
                  {b} BHK
                </Chip>
              ))}
            </ChipGroup>
          )}

          {facets.types.length > 0 && (
            <ChipGroup label="Type">
              <Chip active={filters.type === 'all'} onClick={() => set('type', 'all')}>All</Chip>
              {facets.types.map((t) => (
                <Chip key={t} active={filters.type === t} onClick={() => set('type', t)}>{t}</Chip>
              ))}
            </ChipGroup>
          )}

          {facets.facings.length > 0 && (
            <ChipGroup label="Facing">
              <Chip active={filters.facing === 'all'} onClick={() => set('facing', 'all')}>All</Chip>
              {FACINGS.filter((f) => facets.facings.includes(f)).map((f) => (
                <Chip key={f} active={filters.facing === f} onClick={() => set('facing', f)}>{f}</Chip>
              ))}
            </ChipGroup>
          )}

          {facets.areas.length > 0 && (
            <ChipGroup label="Area">
              <Chip active={filters.area === 'all'} onClick={() => set('area', 'all')}>All</Chip>
              {facets.areas.map((a) => (
                <Chip key={a} active={filters.area === a} onClick={() => set('area', a)}>
                  {areaBucketLabel(a)}
                </Chip>
              ))}
            </ChipGroup>
          )}

          {facets.priceCeil > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="plan-hd">Price</span>
              <PriceRange
                ceil={facets.priceCeil}
                step={facets.priceStep}
                value={filters.price}
                onChange={(v) => set('price', v)}
              />
            </div>
          )}

          {active && (
            <button
              type="button"
              onClick={reset}
              className="plan-dim self-start text-[11.5px] font-medium underline underline-offset-2 hover:text-white"
            >
              Reset filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ChipGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="plan-hd">{label}</span>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Chip({
  active, onClick, dot, children,
}: {
  active: boolean;
  onClick: () => void;
  dot?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="plan-chip px-2.5 py-1 text-[12px] font-medium"
    >
      {dot && <span className="block h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: dot }} />}
      {children}
    </button>
  );
}

// Dual-thumb slider from two overlaid native range inputs (no component
// libraries per project rules). Inputs are transparent except their thumbs so
// both stay grabbable; track/fill are plain divs underneath. Whichever thumb
// sits past the midpoint is raised above the other so they never trap.
function PriceRange({
  ceil, step, value, onChange,
}: {
  ceil: number;
  step: number;
  value: [number, number];
  onChange: (v: [number, number]) => void;
}) {
  const lo = Math.max(0, Math.min(value[0], ceil));
  const hi = Number.isFinite(value[1]) ? Math.max(lo, Math.min(value[1], ceil)) : ceil;
  const loOnTop = lo >= ceil / 2;
  const span = ceil || 1;
  const loFrac = Math.min(1, Math.max(0, lo / span));
  const hiFrac = Math.min(1, Math.max(0, hi / span));

  const inputBase: React.CSSProperties = {
    position: 'absolute', left: 0, right: 0, width: '100%', height: 16,
    margin: 0, background: 'transparent', pointerEvents: 'none',
    WebkitAppearance: 'none', appearance: 'none',
  };

  return (
    <div className="x-price-range">
      <style>{`
        .x-price-range input[type=range]:focus { outline: none; }
        .x-price-range input[type=range]::-webkit-slider-runnable-track { height: 16px; background: transparent; border: none; }
        .x-price-range input[type=range]::-moz-range-track { height: 16px; background: transparent; border: none; }
        .x-price-range input[type=range]::-webkit-slider-thumb {
          -webkit-appearance: none; appearance: none; pointer-events: auto;
          height: 15px; width: 15px; border-radius: 50%;
          background: var(--color-accent-2); border: 2px solid #fff;
          box-shadow: 0 1px 3px rgba(0,0,0,0.5); cursor: pointer; margin-top: 0;
        }
        .x-price-range input[type=range]::-moz-range-thumb {
          pointer-events: auto; height: 15px; width: 15px; border-radius: 50%;
          background: var(--color-accent-2); border: 2px solid #fff;
          box-shadow: 0 1px 3px rgba(0,0,0,0.5); cursor: pointer;
        }
      `}</style>

      <div className="mb-2 flex items-baseline justify-between">
        <span className="mono text-[12.5px] font-semibold">{formatPriceShort(lo)}</span>
        <span className="plan-dim text-[10.5px]">to</span>
        <span className="mono text-[12.5px] font-semibold">{formatPriceShort(hi)}</span>
      </div>

      <div className="relative flex h-[18px] items-center">
        <div className="absolute left-[7px] right-[7px] top-1/2 h-1 -translate-y-1/2 rounded-full bg-[rgba(255,255,255,0.16)]" />
        <div
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-[color:var(--color-accent-2)]"
          style={{
            left: `calc(7px + ${loFrac} * (100% - 14px))`,
            width: `calc(${Math.max(0, hiFrac - loFrac)} * (100% - 14px))`,
          }}
        />
        <input
          type="range" min={0} max={ceil} step={step} value={lo}
          aria-label="Minimum price"
          onChange={(e) => onChange([Math.min(Number(e.target.value), hi), hi])}
          style={{ ...inputBase, zIndex: loOnTop ? 5 : 3 }}
        />
        <input
          type="range" min={0} max={ceil} step={step} value={hi}
          aria-label="Maximum price"
          onChange={(e) => onChange([lo, Math.max(Number(e.target.value), lo)])}
          style={{ ...inputBase, zIndex: 4 }}
        />
      </div>
    </div>
  );
}

export default memo(FilterBar);
