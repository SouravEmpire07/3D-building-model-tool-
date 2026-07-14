'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Tables } from '@/types/database'

type Subscription = Tables<'company_subscriptions'>

const STATUSES = ['trialing', 'active', 'past_due', 'suspended', 'canceled'] as const
type Status = (typeof STATUSES)[number]

const STATUS_STYLE: Record<Status, string> = {
  trialing: 'bg-blue-50 text-blue-700 border-blue-200',
  active: 'bg-green-50 text-green-700 border-green-200',
  past_due: 'bg-amber-50 text-amber-800 border-amber-200',
  suspended: 'bg-red-50 text-red-700 border-red-200',
  canceled: 'bg-gray-100 text-gray-500 border-gray-200',
}

const STATUS_LABEL: Record<Status, string> = {
  trialing: 'Trialing',
  active: 'Active',
  past_due: 'Past due',
  suspended: 'Suspended',
  canceled: 'Canceled',
}

function StatusBadge({ status }: { status: string }) {
  const s = (STATUSES as readonly string[]).includes(status) ? (status as Status) : 'active'
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded text-xs font-medium border ${STATUS_STYLE[s]}`}>
      {STATUS_LABEL[s]}
    </span>
  )
}

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent'

export default function SubscriptionPanel({
  companyId,
  subscription,
  isSuper,
}: {
  companyId: string
  subscription: Subscription | null
  isSuper: boolean
}) {
  const router = useRouter()
  const [status, setStatus] = useState<Status>((subscription?.status as Status) ?? 'active')
  const [plan, setPlan] = useState(subscription?.plan ?? 'standard')
  const [periodEnd, setPeriodEnd] = useState(subscription?.current_period_end?.slice(0, 10) ?? '')
  const [billingEmail, setBillingEmail] = useState(subscription?.billing_email ?? '')
  const [gstin, setGstin] = useState(subscription?.gstin ?? '')
  const [notes, setNotes] = useState(subscription?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const renewalLabel = subscription?.current_period_end
    ? new Date(subscription.current_period_end).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : null

  // ── Company admin: read-only status ──────────────────────────────────────
  if (!isSuper) {
    return (
      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-3">
        <div>
          <h2 className="text-sm font-medium text-gray-800">Subscription</h2>
          <p className="text-xs text-gray-400">Your plan and billing status.</p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={subscription?.status ?? 'active'} />
          <span className="text-sm text-gray-600">Plan: <span className="font-medium">{subscription?.plan ?? 'standard'}</span></span>
        </div>
        {renewalLabel && <p className="text-xs text-gray-500">Renews / valid until {renewalLabel}.</p>}
        <p className="text-xs text-gray-400">To change your plan or billing details, contact your account manager.</p>
      </section>
    )
  }

  // ── Super-admin: editable ────────────────────────────────────────────────
  async function handleSave() {
    setSaving(true)
    setError(null)
    const supabase = createBrowserClient()
    const { error: err } = await supabase.from('company_subscriptions').upsert(
      {
        company_id: companyId,
        status,
        plan: plan.trim() || 'standard',
        current_period_end: periodEnd ? new Date(periodEnd).toISOString() : null,
        billing_email: billingEmail.trim() || null,
        gstin: gstin.trim() || null,
        notes: notes.trim() || null,
      },
      { onConflict: 'company_id' },
    )
    setSaving(false)
    if (err) {
      setError(err.message)
      return
    }
    setToast('Subscription saved')
    setTimeout(() => setToast(null), 3000)
    router.refresh()
  }

  return (
    <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-medium text-gray-800">Subscription &amp; Billing</h2>
          <p className="text-xs text-gray-400">Manual billing — set status after invoicing.</p>
        </div>
        <StatusBadge status={status} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
          <select value={status} onChange={(e) => setStatus(e.target.value as Status)} className={`${inputClass} bg-white`}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
          {(status === 'suspended' || status === 'canceled') && (
            <p className="mt-1 text-xs text-red-600">This pauses the company’s public site.</p>
          )}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Plan</label>
          <input type="text" value={plan} onChange={(e) => setPlan(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Valid until / next renewal</label>
          <input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Billing email</label>
          <input type="email" value={billingEmail} onChange={(e) => setBillingEmail(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">GSTIN</label>
          <input type="text" value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} maxLength={15} className={`${inputClass} font-mono`} />
        </div>
        <div className="col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
          <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Annual plan, invoice #123, paid till Mar 2027" className={inputClass} />
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="px-5 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 transition-colors"
      >
        {saving ? 'Saving…' : 'Save Subscription'}
      </button>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-lg text-sm text-white bg-gray-900 shadow-lg">
          {toast}
        </div>
      )}
    </section>
  )
}
