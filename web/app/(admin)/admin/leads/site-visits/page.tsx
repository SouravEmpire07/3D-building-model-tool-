'use client'

import { useEffect, useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Tables } from '@/types/database'

type Booking = Tables<'site_visit_bookings'> & {
  projects: { name: string } | null
  phases: { name: string } | null
  plots: { plot_identifier: string } | null
}

const TIME_SLOT_LABELS: Record<string, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
}

function formatDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatDateTime(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function SiteVisitsPage() {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'pending'>('all')

  useEffect(() => {
    const supabase = createBrowserClient()
    supabase
      .from('site_visit_bookings')
      .select('*, projects(name), phases(name), plots(plot_identifier)')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setBookings((data as Booking[]) ?? [])
        setLoading(false)
      })
  }, [])

  const visible =
    filter === 'pending' ? bookings.filter((b) => !b.pushed_to_crm) : bookings

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Site Visit Bookings</h1>
          <p className="text-sm text-gray-400 mt-0.5">{bookings.length} total</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
              filter === 'all'
                ? 'bg-gray-900 text-white'
                : 'border border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilter('pending')}
            className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
              filter === 'pending'
                ? 'bg-gray-900 text-white'
                : 'border border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            Pending CRM
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-14 bg-gray-100 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="text-center py-16 text-gray-400 text-sm">No bookings found.</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left px-4 py-3 font-medium text-gray-500">Name</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Phone</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Preferred Date</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Slot</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Context</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">Received</th>
                <th className="text-left px-4 py-3 font-medium text-gray-500">CRM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visible.map((booking) => (
                <tr key={booking.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 text-gray-900 font-medium">{booking.name}</td>
                  <td className="px-4 py-3 text-gray-600">{booking.phone}</td>
                  <td className="px-4 py-3 text-gray-600">
                    {formatDate(booking.preferred_date)}
                  </td>
                  <td className="px-4 py-3 text-gray-600">
                    {booking.preferred_time_slot
                      ? TIME_SLOT_LABELS[booking.preferred_time_slot]
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-gray-500">
                    {[
                      booking.projects?.name,
                      booking.phases?.name,
                      booking.plots?.plot_identifier,
                    ]
                      .filter(Boolean)
                      .join(' › ') || '—'}
                  </td>
                  <td className="px-4 py-3 text-gray-400">
                    {formatDateTime(booking.created_at)}
                  </td>
                  <td className="px-4 py-3">
                    {booking.pushed_to_crm ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-green-50 text-green-700">
                        Pushed
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-amber-50 text-amber-700">
                        Pending
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
