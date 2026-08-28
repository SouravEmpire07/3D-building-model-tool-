'use client'

import { useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Tables } from '@/types/database'

type Lead = Tables<'saas_leads'>

const STATUS_STYLE: Record<string, string> = {
  new: 'bg-blue-50 text-blue-700 border-blue-200',
  contacted: 'bg-amber-50 text-amber-800 border-amber-200',
  closed: 'bg-gray-100 text-gray-500 border-gray-200',
}

export default function SaasLeadsTable({ leads: initial }: { leads: Lead[] }) {
  const [leads, setLeads] = useState(initial)

  async function setStatus(id: string, status: string) {
    setLeads((ls) => ls.map((l) => (l.id === id ? { ...l, status } : l)))
    const supabase = createBrowserClient()
    await supabase.from('saas_leads').update({ status }).eq('id', id)
  }

  if (leads.length === 0) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-10 text-center text-sm text-gray-400">
        No walkthrough requests yet. They land here the moment someone submits the form on booksft.
      </div>
    )
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-gray-400 uppercase tracking-wide border-b border-gray-200">
            <th className="px-4 py-3 font-medium">Name</th>
            <th className="px-4 py-3 font-medium">Company</th>
            <th className="px-4 py-3 font-medium">Phone</th>
            <th className="px-4 py-3 font-medium">City</th>
            <th className="px-4 py-3 font-medium">Received</th>
            <th className="px-4 py-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {leads.map((lead) => (
            <tr key={lead.id}>
              <td className="px-4 py-3 font-medium text-gray-900">{lead.name}</td>
              <td className="px-4 py-3 text-gray-600">{lead.company_name ?? '—'}</td>
              <td className="px-4 py-3">
                <a href={`tel:${lead.phone}`} className="text-gray-900 hover:underline">{lead.phone}</a>
              </td>
              <td className="px-4 py-3 text-gray-600">{lead.city ?? '—'}</td>
              <td className="px-4 py-3 text-gray-500">
                {new Date(lead.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
              </td>
              <td className="px-4 py-3">
                <select
                  value={lead.status}
                  onChange={(e) => setStatus(lead.id, e.target.value)}
                  className={`text-xs font-medium border rounded px-2 py-1 ${STATUS_STYLE[lead.status] ?? STATUS_STYLE.new}`}
                >
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="closed">Closed</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
