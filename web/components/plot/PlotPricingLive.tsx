'use client'

import { useEffect, useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'
import PlotPricing from './PlotPricing'

type ChargeType = 'percentage' | 'flat' | 'per_sqft'
interface Charge { id: string; label: string; charge_type: ChargeType; value: number; display_order: number }

interface Props {
  plotId: string
  totalPrice: number | null
  areaSqft: number | null
  /** Pass when already known (site-plan viewer has it); omit to fetch by plotId. */
  costPerSqft?: number | null
}

/**
 * Fetches a plot's additional charges (and cost/sqft when not supplied) on demand
 * and renders the shared {@link PlotPricing} dropdown. Lets the quick-glance
 * surfaces (site-plan popup, map sidebar, mobile bottom sheet) show the exact same
 * additional-charges dropdown as the full plot page without preloading charges for
 * every plot. The all-in total is visible immediately; the breakdown fills in once
 * the charges load.
 */
export default function PlotPricingLive({ plotId, totalPrice, areaSqft, costPerSqft }: Props) {
  const [charges, setCharges] = useState<Charge[]>([])
  const [rate, setRate] = useState<number | null>(costPerSqft ?? null)

  useEffect(() => {
    let cancelled = false
    const supabase = createBrowserClient()
    const needRate = costPerSqft === undefined

    Promise.all([
      supabase.from('plot_charges').select('id, label, charge_type, value, display_order').eq('plot_id', plotId),
      needRate
        ? supabase.from('plots').select('cost_per_sqft').eq('id', plotId).maybeSingle()
        : Promise.resolve(null),
    ]).then(([chRes, costRes]) => {
      if (cancelled) return
      const list = ((chRes.data ?? []) as Charge[])
        .map((c) => ({ ...c, value: Number(c.value), display_order: c.display_order ?? 0 }))
        .sort((a, b) => a.display_order - b.display_order)
      setCharges(list)
      const fetchedRate = (costRes as { data?: { cost_per_sqft: number | null } } | null)?.data?.cost_per_sqft
      if (needRate && fetchedRate != null) setRate(Number(fetchedRate))
    })

    return () => { cancelled = true }
  }, [plotId, costPerSqft])

  return (
    <PlotPricing
      costPerSqft={rate}
      totalPrice={totalPrice}
      areaSqft={areaSqft}
      charges={charges}
      compact
    />
  )
}
