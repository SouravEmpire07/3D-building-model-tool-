'use client';

import { useState } from 'react';
import type { ChargeBasis, ChargeKind } from '@/types/db';
import { inr } from '@/lib/format';

export interface ResolvedCharge {
  label: string;
  kind: ChargeKind;
  value: number;
  basis: ChargeBasis;
  display_order: number;
}

interface Props {
  ratePerSqft: number;
  areaSqft: number;
  charges: ResolvedCharge[];
  total: number;
}

/**
 * The pricing convention, carried over from v1 deliberately:
 *
 *   base  = rate × area, EXCLUDING every premium
 *   total = base + every itemised charge
 *
 * Premiums are never folded into the rate. A buyer should be able to see what
 * each line costs and why. v2 adds `basis`, so a charge levied on
 * base-plus-charges (stamp duty, typically) is computed honestly instead of
 * being faked as a flat amount the way v1 forced.
 */
export default function UnitPricing({ ratePerSqft, areaSqft, charges, total }: Props) {
  const [open, setOpen] = useState(false);

  const base = ratePerSqft * areaSqft;
  const sorted = [...charges].sort((a, b) => a.display_order - b.display_order);

  // Percentages on `base_plus_charges` need the flat lines resolved first.
  const flatTotal = sorted
    .filter((c) => c.kind !== 'percentage')
    .reduce((s, c) => s + (c.kind === 'per_sqft' ? c.value * areaSqft : c.value), 0);

  const amountOf = (c: ResolvedCharge) => {
    if (c.kind === 'flat') return c.value;
    if (c.kind === 'per_sqft') return c.value * areaSqft;
    return ((c.basis === 'base_plus_charges' ? base + flatTotal : base) * c.value) / 100;
  };

  const hintOf = (c: ResolvedCharge) => {
    if (c.kind === 'per_sqft') return `₹${c.value.toLocaleString('en-IN')}/ft² × ${areaSqft.toLocaleString('en-IN')}`;
    if (c.kind === 'percentage') {
      return `${c.value}% of ${c.basis === 'base_plus_charges' ? 'base + charges' : 'base'}`;
    }
    return null;
  };

  return (
    <div className="panel overflow-hidden">
      {/* One line, not three: the rate and the area ARE the base-price sum, and
          the area is already stated once in the unit's Specification block. */}
      <div className="flex flex-col gap-2.5 p-4">
        <Row
          label="Base price"
          hint={`₹${ratePerSqft.toLocaleString('en-IN')}/ft² × ${areaSqft.toLocaleString('en-IN')} ft²`}
          value={inr(base)}
        />
      </div>

      {sorted.length > 0 && (
        <div className="border-t border-[color:var(--color-line-soft)]">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition ${
              open ? 'bg-[color:var(--color-paper-2)]' : 'hover:bg-[color:var(--color-paper)]'
            }`}
          >
            <span className="text-[13px] font-semibold">
              Additional charges
              <span className="ml-1.5 font-normal text-[color:var(--color-muted)]">
                ({sorted.length})
              </span>
            </span>
            <span className="mono text-[12.5px] text-[color:var(--color-muted)]">
              {open ? 'Hide' : inr(sorted.reduce((s, c) => s + amountOf(c), 0))}
            </span>
          </button>

          {open && (
            <ul className="flex flex-col gap-2 px-4 pb-3.5">
              {sorted.map((c) => (
                <li key={c.label} className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px]">
                    {c.label}
                    {hintOf(c) && (
                      <span className="mono ml-1.5 text-[11px] text-[color:var(--color-muted)]">
                        {hintOf(c)}
                      </span>
                    )}
                  </span>
                  <span className="mono shrink-0 text-[13px] font-medium">{inr(amountOf(c))}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex items-baseline justify-between gap-3 border-t border-[color:var(--color-line)] bg-[color:var(--color-paper)] px-4 py-3.5">
        <span className="text-[13px] font-semibold">All-inclusive</span>
        <span className="mono text-[19px] font-semibold tracking-tight">{inr(total)}</span>
      </div>
    </div>
  );
}

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[13px] font-semibold">
        {label}
        {hint && (
          <span className="mono ml-1.5 text-[11px] font-normal text-[color:var(--color-muted)]">
            {hint}
          </span>
        )}
      </span>
      <span className="mono text-[13px] font-medium">{value}</span>
    </div>
  );
}
