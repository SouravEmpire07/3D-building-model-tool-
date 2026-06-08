'use client'

import { useState, useCallback } from 'react'
import Link from 'next/link'
import { createBrowserClient } from '@/lib/supabase/client'
import BulkPricingModal from '@/components/admin/BulkPricingModal'
import type { Tables } from '@/types/database'

type Plot = Tables<'plots'>
type PlotStatus = 'available' | 'booked' | 'blocked'

interface PlotListProps {
  plots: Plot[]
  projectId: string
}

const STATUS_COLORS: Record<PlotStatus, string> = {
  available: '#22c55e',
  booked: '#ef4444',
  blocked: '#9ca3af',
}

const STATUS_LABELS: Record<PlotStatus, string> = {
  available: 'Available',
  booked: 'Booked',
  blocked: 'Blocked',
}

function formatCurrency(n: number | null) {
  if (n === null) return '—'
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n)
}

export default function PlotList({ plots: initialPlots, projectId }: PlotListProps) {
  const [plots, setPlots] = useState<Plot[]>(initialPlots)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [openDropdown, setOpenDropdown] = useState<string | null>(null)
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)

  function showToast(message: string, type: 'success' | 'error' = 'success') {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }, [])

  function toggleSelectAll() {
    if (selected.size === plots.length) {
      setSelected(new Set())
    } else {
      setSelected(new Set(plots.map((p) => p.id)))
    }
  }

  async function handleStatusChange(plotId: string, newStatus: PlotStatus) {
    setOpenDropdown(null)
    const prev = plots.find((p) => p.id === plotId)?.status
    if (prev === newStatus) return

    setUpdatingId(plotId)
    setPlots((ps) => ps.map((p) => (p.id === plotId ? { ...p, status: newStatus } : p)))

    const supabase = createBrowserClient()
    const { error } = await supabase
      .from('plots')
      .update({ status: newStatus })
      .eq('id', plotId)

    setUpdatingId(null)

    if (error) {
      setPlots((ps) => ps.map((p) => (p.id === plotId ? { ...p, status: prev! } : p)))
      showToast('Failed to update status.', 'error')
    }
  }

  function handleBulkSuccess() {
    setSelected(new Set())
    showToast(`Pricing applied to ${selected.size} plots.`)
    const supabase = createBrowserClient()
    supabase
      .from('plots')
      .select('*')
      .eq('project_id', projectId)
      .order('plot_identifier')
      .then(({ data }) => {
        if (data) setPlots(data)
      })
  }

  return (
    <div>
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-lg text-sm text-white shadow-lg transition-all ${
            toast.type === 'error' ? 'bg-red-600' : 'bg-gray-900'
          }`}
        >
          {toast.message}
        </div>
      )}

      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500">
          {plots.length} plot{plots.length !== 1 ? 's' : ''}
          {selected.size > 0 && (
            <span className="ml-2 text-gray-900 font-medium">· {selected.size} selected</span>
          )}
        </p>
        <div className="flex gap-2">
          {selected.size > 0 && (
            <button
              onClick={() => setShowBulkModal(true)}
              className="px-3 py-1.5 text-sm font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800 transition-colors"
            >
              Bulk Pricing ({selected.size})
            </button>
          )}
          <Link
            href={`/admin/projects/${projectId}/plots/new`}
            className="px-3 py-1.5 text-sm font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800 transition-colors"
          >
            + Add Plot
          </Link>
        </div>
      </div>

      {plots.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-lg border border-gray-200 text-gray-400 text-sm">
          No plots yet. Add one or draw polygons in the mapping tool first.
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={selected.size === plots.length && plots.length > 0}
                    ref={(el) => {
                      if (el) el.indeterminate = selected.size > 0 && selected.size < plots.length
                    }}
                    onChange={toggleSelectAll}
                    className="rounded"
                  />
                </th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Identifier</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Phase</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Dimensions</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Facing</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Status</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Price</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {plots.map((plot) => (
                <tr key={plot.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selected.has(plot.id)}
                      onChange={() => toggleSelect(plot.id)}
                      className="rounded"
                    />
                  </td>
                  <td className="px-4 py-3 font-medium text-gray-900">{plot.plot_identifier}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs">{(plot as unknown as { phase_name?: string | null }).phase_name ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-600">
                    {plot.width_ft && plot.depth_ft
                      ? `${plot.width_ft}×${plot.depth_ft} ft`
                      : plot.area_sqft
                      ? `${plot.area_sqft} sqft`
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{plot.facing ?? '—'}</td>
                  <td className="px-4 py-3">
                    <div className="relative inline-block">
                      <button
                        onClick={() =>
                          setOpenDropdown(openDropdown === plot.id ? null : plot.id)
                        }
                        disabled={updatingId === plot.id}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium text-white transition-opacity disabled:opacity-50"
                        style={{ backgroundColor: STATUS_COLORS[plot.status] }}
                      >
                        {STATUS_LABELS[plot.status]}
                        <svg
                          className="w-3 h-3"
                          viewBox="0 0 12 12"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                        >
                          <path d="M3 4.5l3 3 3-3" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>

                      {openDropdown === plot.id && (
                        <>
                          <div
                            className="fixed inset-0 z-10"
                            onClick={() => setOpenDropdown(null)}
                          />
                          <div className="absolute left-0 top-full mt-1 z-20 bg-white rounded-lg border border-gray-200 shadow-lg overflow-hidden min-w-[130px]">
                            {(['available', 'booked', 'blocked'] as PlotStatus[]).map((s) => (
                              <button
                                key={s}
                                onClick={() => handleStatusChange(plot.id, s)}
                                className="flex items-center gap-2 w-full px-3 py-2 text-xs text-left hover:bg-gray-50 transition-colors"
                              >
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: STATUS_COLORS[s] }}
                                />
                                {STATUS_LABELS[s]}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-gray-600">{formatCurrency(plot.total_price)}</td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/projects/${projectId}/plots/${plot.id}`}
                      className="text-xs text-gray-400 hover:text-gray-900 transition-colors"
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showBulkModal && (
        <BulkPricingModal
          plotIds={Array.from(selected)}
          onClose={() => setShowBulkModal(false)}
          onSuccess={handleBulkSuccess}
        />
      )}
    </div>
  )
}
