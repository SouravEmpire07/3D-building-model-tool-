'use client'

import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'

type ChargeType = 'percentage' | 'flat' | 'per_sqft'

interface Charge {
  id: string
  label: string
  charge_type: ChargeType
  value: number
  display_order: number
}

interface Props {
  costPerSqft: number | null
  totalPrice: number | null
  areaSqft: number | null
  charges: Charge[]
}

function formatPrice(amount: number): string {
  if (amount >= 10_000_000) return `₹${(amount / 10_000_000).toFixed(2)} Cr`
  if (amount >= 100_000) return `₹${(amount / 100_000).toFixed(2)} L`
  return `₹${amount.toLocaleString('en-IN')}`
}

function computeChargeAmount(charge: Charge, basePrice: number, areaSqft: number | null): number {
  if (charge.charge_type === 'percentage') {
    return (basePrice * charge.value) / 100
  }
  if (charge.charge_type === 'per_sqft') {
    return areaSqft ? charge.value * areaSqft : 0
  }
  return charge.value
}

export default function PricingBreakdown({ costPerSqft, totalPrice, areaSqft, charges }: Props) {
  const [isOpen, setIsOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!panelRef.current) return
    if (isOpen) {
      gsap.fromTo(
        panelRef.current,
        { height: 0, opacity: 0 },
        { height: 'auto', opacity: 1, duration: 0.3, ease: 'power2.out' }
      )
    } else {
      gsap.to(panelRef.current, {
        height: 0,
        opacity: 0,
        duration: 0.25,
        ease: 'power2.inOut',
      })
    }
  }, [isOpen])

  const sortedCharges = [...charges].sort((a, b) => a.display_order - b.display_order)
  const base = totalPrice ?? 0
  const totalCharges = sortedCharges.reduce(
    (sum, c) => sum + computeChargeAmount(c, base, areaSqft),
    0
  )
  const grandTotal = base + totalCharges

  return (
    <section className="space-y-4">
      <h2 className="text-lg sm:text-lg font-semibold text-neutral-900">Pricing</h2>

      {/* Base price summary */}
      <div className="bg-neutral-50 rounded-xl p-4 sm:p-5 space-y-3">
        {costPerSqft !== null && (
          <div className="flex justify-between items-baseline">
            <span className="text-sm text-neutral-500">Rate</span>
            <span className="text-sm font-medium text-neutral-700">
              ₹{costPerSqft.toLocaleString('en-IN')} / sqft
            </span>
          </div>
        )}

        {areaSqft !== null && (
          <div className="flex justify-between items-baseline">
            <span className="text-sm text-neutral-500">Area</span>
            <span className="text-sm font-medium text-neutral-700">
              {areaSqft.toLocaleString('en-IN')} sqft
            </span>
          </div>
        )}

        <div className="flex justify-between items-baseline pt-3 border-t border-neutral-200">
          <span className="text-sm font-semibold text-neutral-800">Plot price</span>
          <span className="text-xl font-bold text-neutral-900">
            {totalPrice !== null ? formatPrice(totalPrice) : '—'}
          </span>
        </div>

        {/* Charges accordion */}
        {sortedCharges.length > 0 && (
          <div>
            <button
              onClick={() => setIsOpen((v) => !v)}
              className="w-full flex items-center justify-between pt-2 text-sm text-neutral-500 hover:text-neutral-800 transition-colors"
            >
              <span>
                {isOpen ? 'Hide' : 'View'} additional charges
                {!isOpen && totalPrice !== null && (
                  <span className="ml-2 text-neutral-400">
                    (+{formatPrice(totalCharges)})
                  </span>
                )}
              </span>
              <svg
                className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            <div ref={panelRef} className="overflow-hidden h-0 opacity-0">
              <div className="pt-3 space-y-2">
                {sortedCharges.map((charge) => {
                  const amount = computeChargeAmount(charge, base, areaSqft)
                  return (
                    <div key={charge.id} className="flex justify-between items-baseline text-sm">
                      <span className="text-neutral-500">
                        {charge.label}
                        {charge.charge_type === 'percentage' && (
                          <span className="ml-1 text-neutral-400">({charge.value}%)</span>
                        )}
                        {charge.charge_type === 'per_sqft' && (
                          <span className="ml-1 text-neutral-400">(₹{charge.value}/sqft × {areaSqft?.toLocaleString('en-IN')})</span>
                        )}
                      </span>
                      <span className="text-neutral-700">{formatPrice(amount)}</span>
                    </div>
                  )
                })}

                <div className="flex justify-between items-baseline pt-3 border-t border-neutral-200">
                  <span className="text-sm font-semibold text-neutral-800">Total (all-in)</span>
                  <span className="text-base font-bold text-neutral-900">
                    {formatPrice(grandTotal)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
