'use client'

import { useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'

interface Charge {
  label: string
  charge_type: 'percentage' | 'flat'
  value: string
}

interface BulkPricingModalProps {
  plotIds: string[]
  onClose: () => void
  onSuccess: () => void
}

export default function BulkPricingModal({ plotIds, onClose, onSuccess }: BulkPricingModalProps) {
  const [costPerSqft, setCostPerSqft] = useState('')
  const [totalPrice, setTotalPrice] = useState('')
  const [charges, setCharges] = useState<Charge[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function addCharge() {
    setCharges((prev) => [...prev, { label: '', charge_type: 'percentage', value: '' }])
  }

  function removeCharge(i: number) {
    setCharges((prev) => prev.filter((_, idx) => idx !== i))
  }

  function updateCharge(i: number, field: keyof Charge, val: string) {
    setCharges((prev) => prev.map((c, idx) => (idx === i ? { ...c, [field]: val } : c)))
  }

  async function handleConfirm() {
    if (!costPerSqft || !totalPrice) {
      setError('Cost per sqft and total price are required.')
      return
    }

    const parsedCharges = charges.map((c, idx) => ({
      label: c.label,
      charge_type: c.charge_type,
      value: parseFloat(c.value) || 0,
      display_order: idx,
    }))

    for (const c of parsedCharges) {
      if (!c.label.trim()) {
        setError('All charge labels are required.')
        return
      }
    }

    setSaving(true)
    setError(null)

    const supabase = createBrowserClient()
    const { error: rpcError } = await supabase.rpc('apply_bulk_pricing', {
      plot_ids: plotIds,
      p_cost_per_sqft: parseFloat(costPerSqft),
      p_total_price: parseFloat(totalPrice),
      p_charges: parsedCharges,
    })

    setSaving(false)

    if (rpcError) {
      setError(rpcError.message)
      return
    }

    onSuccess()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-4 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-base font-semibold text-gray-900">Bulk Pricing</h2>
          <p className="text-sm text-gray-400 mt-0.5">
            Applying to {plotIds.length} plot{plotIds.length !== 1 ? 's' : ''}. This overwrites
            existing pricing.
          </p>
        </div>

        <div className="px-6 py-5 space-y-5 max-h-[60vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Cost per sqft (₹)
              </label>
              <input
                type="number"
                min="0"
                value={costPerSqft}
                onChange={(e) => setCostPerSqft(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                placeholder="e.g. 5000"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Total price (₹)
              </label>
              <input
                type="number"
                min="0"
                value={totalPrice}
                onChange={(e) => setTotalPrice(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                placeholder="e.g. 3500000"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-gray-700">Additional Charges</label>
              <button
                type="button"
                onClick={addCharge}
                className="text-xs text-gray-500 hover:text-gray-900 underline"
              >
                + Add charge
              </button>
            </div>

            {charges.length === 0 && (
              <p className="text-xs text-gray-400">No additional charges.</p>
            )}

            <div className="space-y-3">
              {charges.map((charge, i) => (
                <div key={i} className="flex gap-2 items-start">
                  <input
                    type="text"
                    placeholder="Label"
                    value={charge.label}
                    onChange={(e) => updateCharge(i, 'label', e.target.value)}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                  />
                  <select
                    value={charge.charge_type}
                    onChange={(e) =>
                      updateCharge(i, 'charge_type', e.target.value as 'percentage' | 'flat')
                    }
                    className="px-2 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                  >
                    <option value="percentage">%</option>
                    <option value="flat">₹</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    placeholder="Value"
                    value={charge.value}
                    onChange={(e) => updateCharge(i, 'value', e.target.value)}
                    className="w-24 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                  />
                  <button
                    type="button"
                    onClick={() => removeCharge(i)}
                    className="px-2 py-2 text-gray-400 hover:text-red-600 transition-colors"
                    aria-label="Remove charge"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800 transition-colors disabled:opacity-50"
          >
            {saving ? 'Applying…' : 'Apply Pricing'}
          </button>
        </div>
      </div>
    </div>
  )
}
