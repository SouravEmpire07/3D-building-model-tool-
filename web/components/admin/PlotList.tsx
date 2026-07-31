'use client'

import { useState, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { createBrowserClient } from '@/lib/supabase/client'
import BulkEditModal from '@/components/admin/BulkEditModal'
import type { Tables } from '@/types/database'

type Plot = Tables<'plots'>
type PlotStatus = 'available' | 'booked' | 'sold' | 'blocked' | 'negotiation'

interface PlotListProps {
  plots: Plot[]
  projectId: string
  /** Owning company — namespaces uploads for tenant isolation. */
  companyId: string
}

const STATUS_COLORS: Record<PlotStatus, string> = {
  available: '#22c55e',
  booked: '#ef4444',
  sold: '#7f1d1d',
  blocked: '#9ca3af',
  negotiation: '#f59e0b',
}

const STATUS_LABELS: Record<PlotStatus, string> = {
  available: 'Available',
  booked: 'Booked',
  sold: 'Sold',
  blocked: 'Blocked',
  negotiation: 'Negotiation',
}

function formatCurrency(n: number | null) {
  if (n === null) return '—'
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n)
}

function plotPhase(p: Plot): string | null {
  return (p as unknown as { phase_name?: string | null }).phase_name ?? null
}

const selectCls =
  'px-2.5 py-1.5 border border-gray-300 rounded-md text-sm bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900'

export default function PlotList({ plots: initialPlots, projectId, companyId }: PlotListProps) {
  const [plots, setPlots] = useState<Plot[]>(initialPlots)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [openDropdown, setOpenDropdown] = useState<string | null>(null)
  const [showBulkEdit, setShowBulkEdit] = useState(false)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)

  // ── Filters ──
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | PlotStatus>('all')
  const [phaseFilter, setPhaseFilter] = useState('all') // 'all' | '__none__' | phase name
  const [facingFilter, setFacingFilter] = useState('all')

  const phaseOptions = useMemo(() => {
    const set = new Set<string>()
    for (const p of plots) {
      const ph = plotPhase(p)
      if (ph) set.add(ph)
    }
    return Array.from(set).sort()
  }, [plots])

  const facingOptions = useMemo(() => {
    const set = new Set<string>()
    for (const p of plots) if (p.facing) set.add(p.facing)
    return Array.from(set).sort()
  }, [plots])

  const filteredPlots = useMemo(() => {
    const q = search.trim().toLowerCase()
    return plots.filter((p) => {
      if (q && !p.plot_identifier.toLowerCase().includes(q)) return false
      if (statusFilter !== 'all' && p.status !== statusFilter) return false
      if (phaseFilter !== 'all') {
        const ph = plotPhase(p)
        if (phaseFilter === '__none__' ? ph !== null : ph !== phaseFilter) return false
      }
      if (facingFilter !== 'all' && p.facing !== facingFilter) return false
      return true
    })
  }, [plots, search, statusFilter, phaseFilter, facingFilter])

  const filtersActive =
    search.trim() !== '' || statusFilter !== 'all' || phaseFilter !== 'all' || facingFilter !== 'all'

  function clearFilters() {
    setSearch('')
    setStatusFilter('all')
    setPhaseFilter('all')
    setFacingFilter('all')
  }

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
    const allSelected = filteredPlots.length > 0 && filteredPlots.every((p) => selected.has(p.id))
    if (allSelected) {
      setSelected((prev) => {
        const next = new Set(prev)
        filteredPlots.forEach((p) => next.delete(p.id))
        return next
      })
    } else {
      setSelected((prev) => {
        const next = new Set(prev)
        filteredPlots.forEach((p) => next.add(p.id))
        return next
      })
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

  function handleBulkEditSuccess(message: string) {
    setSelected(new Set())
    showToast(message)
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
          {filtersActive
            ? `${filteredPlots.length} of ${plots.length} plot${plots.length !== 1 ? 's' : ''}`
            : `${plots.length} plot${plots.length !== 1 ? 's' : ''}`}
          {selected.size > 0 && (
            <span className="ml-2 text-gray-900 font-medium">· {selected.size} selected</span>
          )}
        </p>
        <div className="flex gap-2">
          {selected.size > 0 && (
            <button
              onClick={() => setShowBulkEdit(true)}
              className="px-3 py-1.5 text-sm font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800 transition-colors"
            >
              Edit Selected ({selected.size})
            </button>
          )}
        </div>
      </div>

      {plots.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search identifier…"
            className="px-3 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 w-44"
          />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | PlotStatus)} className={selectCls}>
            <option value="all">All statuses</option>
            <option value="available">Available</option>
            <option value="booked">Booked</option>
            <option value="sold">Sold</option>
            <option value="blocked">Blocked</option>
            <option value="negotiation">Negotiation</option>
          </select>
          <select value={phaseFilter} onChange={(e) => setPhaseFilter(e.target.value)} className={selectCls}>
            <option value="all">All phases</option>
            {phaseOptions.map((ph) => (
              <option key={ph} value={ph}>{ph}</option>
            ))}
            <option value="__none__">No phase</option>
          </select>
          <select value={facingFilter} onChange={(e) => setFacingFilter(e.target.value)} className={selectCls}>
            <option value="all">All facings</option>
            {facingOptions.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
          {filtersActive && (
            <button
              onClick={clearFilters}
              className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {plots.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-lg border border-gray-200 text-gray-400 text-sm">
          No plots yet. Draw plot boundaries in{' '}
          <Link
            href={`/admin/projects/${projectId}/mapping`}
            className="text-gray-700 underline underline-offset-2 hover:text-gray-900 transition-colors"
          >
            Polygon Mapping
          </Link>
          , or use <span className="text-gray-700 font-medium">Add Plot</span> to create one and map it later.
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={filteredPlots.length > 0 && filteredPlots.every((p) => selected.has(p.id))}
                    ref={(el) => {
                      if (el) {
                        const sel = filteredPlots.filter((p) => selected.has(p.id)).length
                        el.indeterminate = sel > 0 && sel < filteredPlots.length
                      }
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
              {filteredPlots.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-gray-400">
                    No plots match the current filters.
                  </td>
                </tr>
              )}
              {filteredPlots.map((plot) => {
                const unmapped =
                  !Array.isArray(plot.polygon_coordinates) || plot.polygon_coordinates.length === 0
                return (
                <tr key={plot.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selected.has(plot.id)}
                      onChange={() => toggleSelect(plot.id)}
                      className="rounded"
                    />
                  </td>
                  <td className="px-4 py-3 font-medium text-gray-900">
                    <span className="inline-flex items-center gap-2">
                      {plot.plot_identifier}
                      {unmapped && (
                        <span className="text-[10px] font-medium text-amber-600 border border-amber-200 bg-amber-50 rounded px-1.5 py-0.5">
                          No polygon
                        </span>
                      )}
                    </span>
                  </td>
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
                            {(['available', 'booked', 'sold', 'blocked', 'negotiation'] as PlotStatus[]).map((s) => (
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
                    <div className="flex items-center justify-end gap-3">
                      {unmapped && (
                        <Link
                          href={`/admin/projects/${projectId}/mapping?plot=${plot.id}`}
                          className="text-xs font-medium text-amber-600 hover:text-amber-700 transition-colors"
                        >
                          Map
                        </Link>
                      )}
                      <Link
                        href={`/admin/projects/${projectId}/plots/${plot.id}`}
                        className="text-xs text-gray-400 hover:text-gray-900 transition-colors"
                      >
                        Edit
                      </Link>
                    </div>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {showBulkEdit && (
        <BulkEditModal
          plotIds={Array.from(selected)}
          projectId={projectId}
          companyId={companyId}
          onClose={() => setShowBulkEdit(false)}
          onSuccess={handleBulkEditSuccess}
        />
      )}
    </div>
  )
}
