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
  companySlug,
  subscription,
  isSuper,
  publishedCount,
}: {
  companyId: string
  companySlug: string
  subscription: Subscription | null
  isSuper: boolean
  publishedCount: number
}) {
  const router = useRouter()
  const [status, setStatus] = useState<Status>((subscription?.status as Status) ?? 'active')
  const [plan, setPlan] = useState(subscription?.plan ?? 'standard')
  const [periodEnd, setPeriodEnd] = useState(subscription?.current_period_end?.slice(0, 10) ?? '')
  const [billingEmail, setBillingEmail] = useState(subscription?.billing_email ?? '')
  const [gstin, setGstin] = useState(subscription?.gstin ?? '')
  const [notes, setNotes] = useState(subscription?.notes ?? '')
  const [includedProjects, setIncludedProjects] = useState(subscription?.included_projects ?? 1)
  const [extraProjects, setExtraProjects] = useState(subscription?.extra_projects ?? 0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [wipeConfirm, setWipeConfirm] = useState('')
  const [wiping, setWiping] = useState(false)

  const renewalLabel = subscription?.current_period_end
    ? new Date(subscription.current_period_end).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : null

  const allowance = (subscription?.included_projects ?? 1) + (subscription?.extra_projects ?? 0)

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
        <p className="text-sm text-gray-600">
          Published projects:{' '}
          <span className={`font-medium ${publishedCount >= allowance ? 'text-amber-700' : ''}`}>
            {publishedCount} of {allowance}
          </span>
          {publishedCount >= allowance && (
            <span className="text-xs text-gray-500"> — want to showcase more? Contact us to add projects to your plan.</span>
          )}
        </p>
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
        included_projects: Math.max(0, Math.floor(includedProjects) || 0),
        extra_projects: Math.max(0, Math.floor(extraProjects) || 0),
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

  async function handleWipe() {
    setWiping(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/companies/wipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ company_id: companyId, confirm_slug: wipeConfirm.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(
          data.error === 'not_deletion_due'
            ? 'This company is not flagged for deletion — reactivate or wait for the lifecycle job.'
            : data.error === 'confirm_mismatch'
              ? 'The typed name does not match the company subdomain.'
              : 'Wipe failed. Check the logs and try again.',
        )
        return
      }
      setToast(`Deleted ${data.company} — ${data.files_removed} files removed`)
      setTimeout(() => setToast(null), 5000)
      router.refresh()
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setWiping(false)
    }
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

      <p className="text-sm text-gray-600">
        Published projects:{' '}
        <span className={`font-medium ${publishedCount >= allowance ? 'text-amber-700' : ''}`}>
          {publishedCount} of {allowance}
        </span>{' '}
        <span className="text-xs text-gray-400">(base {subscription?.included_projects ?? 1} + {subscription?.extra_projects ?? 0} paid add-ons)</span>
      </p>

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
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Included projects</label>
          <input type="number" min={0} value={includedProjects} onChange={(e) => setIncludedProjects(Number(e.target.value))} className={inputClass} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Extra projects <span className="font-normal text-gray-400">— paid add-ons</span>
          </label>
          <input type="number" min={0} value={extraProjects} onChange={(e) => setExtraProjects(Number(e.target.value))} className={inputClass} />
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

      {subscription?.deletion_due_at && (
        <div className="border border-red-300 bg-red-50 rounded-lg p-4 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-red-800">Deletion due — unpaid since suspension buffer expired</h3>
            <p className="text-xs text-red-700 mt-1">
              This permanently deletes the company, its admins, projects, plots, leads and every
              uploaded file. It cannot be undone. Reactivate the subscription instead if they have paid.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="text"
              value={wipeConfirm}
              onChange={(e) => setWipeConfirm(e.target.value)}
              placeholder={`Type "${companySlug}" to confirm`}
              className={`${inputClass} max-w-xs font-mono`}
            />
            <button
              type="button"
              onClick={handleWipe}
              disabled={wiping || wipeConfirm.trim().toLowerCase() !== companySlug}
              className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-md hover:bg-red-700 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              {wiping ? 'Deleting…' : 'Delete All Data'}
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-lg text-sm text-white bg-gray-900 shadow-lg">
          {toast}
        </div>
      )}
    </section>
  )
}
