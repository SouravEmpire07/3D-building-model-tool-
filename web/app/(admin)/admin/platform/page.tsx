import { headers } from 'next/headers'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import { TENANT_ROOT_DOMAIN } from '@/lib/tenant'
import type { Tables } from '@/types/database'

// The owners' dashboard (admin.booksft.*): every tenant at a glance —
// subscription state, publish usage, lead flow — with one-click jumps into a
// tenant's own admin or public site. RLS empties all of this for a company
// admin, and proxy.ts never routes them here anyway.

const STATUS_STYLE: Record<string, string> = {
  trialing: 'bg-blue-50 text-blue-700 border-blue-200',
  active: 'bg-green-50 text-green-700 border-green-200',
  past_due: 'bg-amber-50 text-amber-800 border-amber-200',
  suspended: 'bg-red-50 text-red-700 border-red-200',
  canceled: 'bg-gray-100 text-gray-500 border-gray-200',
}

function fmtDate(d: string | null): string | null {
  return d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : null
}

export default async function PlatformOverviewPage() {
  const supabase = await createServerClient()
  const host = (await headers()).get('host') ?? ''
  const isLocal = host.includes('localhost')
  const port = host.split(':')[1]
  const tenantAdminUrl = (slug: string) =>
    isLocal
      ? `http://${slug}.admin.localhost${port ? `:${port}` : ''}/admin`
      : `https://${slug}.admin.${TENANT_ROOT_DOMAIN}/admin`
  const tenantSiteUrl = (slug: string) =>
    isLocal ? `http://${slug}.localhost${port ? `:${port}` : ''}` : `https://${slug}.${TENANT_ROOT_DOMAIN}`

  const [{ data: companies }, { data: subs }, { data: projects }, { data: saasLeads }] = await Promise.all([
    supabase.from('companies').select('id, name, slug, created_at').order('created_at', { ascending: true }),
    supabase.from('company_subscriptions').select('*'),
    supabase.from('projects').select('company_id, is_published'),
    supabase.from('saas_leads').select('id, status'),
  ])

  const subByCompany = new Map((subs ?? []).map((s) => [s.company_id, s as Tables<'company_subscriptions'>]))
  const published = new Map<string, number>()
  const drafts = new Map<string, number>()
  for (const p of projects ?? []) {
    const m = p.is_published ? published : drafts
    m.set(p.company_id, (m.get(p.company_id) ?? 0) + 1)
  }

  const tenants = companies ?? []
  const activeCount = tenants.filter((c) => (subByCompany.get(c.id)?.status ?? 'active') === 'active').length
  const attention = tenants.filter((c) => {
    const s = subByCompany.get(c.id)
    return s && (s.status === 'past_due' || s.status === 'suspended' || s.deletion_due_at)
  })
  const newLeads = (saasLeads ?? []).filter((l) => l.status === 'new').length

  const stats = [
    { label: 'Tenants', value: tenants.length },
    { label: 'Active', value: activeCount },
    { label: 'Need attention', value: attention.length, alert: attention.length > 0 },
    { label: 'New BookSFT leads', value: newLeads, alert: newLeads > 0, href: '/admin/leads/booksft' },
  ]

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-xl font-semibold text-gray-900">Platform Overview</h1>
        <p className="text-sm text-gray-400 mt-0.5">Every tenant, its subscription and usage — the owners&apos; view</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
        {stats.map((s) => {
          const card = (
            <div
              key={s.label}
              className={`bg-white rounded-lg border p-5 ${s.alert ? 'border-amber-300' : 'border-gray-200'}`}
            >
              <div className={`text-2xl font-semibold ${s.alert ? 'text-amber-700' : 'text-gray-900'}`}>{s.value}</div>
              <div className="text-xs text-gray-400 mt-1 uppercase tracking-wide">{s.label}</div>
            </div>
          )
          return s.href ? (
            <Link key={s.label} href={s.href} className="block hover:opacity-80 transition-opacity">
              {card}
            </Link>
          ) : (
            card
          )
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {tenants.map((company) => {
          const sub = subByCompany.get(company.id)
          const status = sub?.status ?? 'active'
          const allowance = (sub?.included_projects ?? 1) + (sub?.extra_projects ?? 0)
          const live = published.get(company.id) ?? 0
          const draftCount = drafts.get(company.id) ?? 0
          const renewal = fmtDate(sub?.current_period_end ?? null)
          return (
            <div key={company.id} className="bg-white rounded-lg border border-gray-200 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-gray-900">{company.name}</div>
                  <a
                    href={tenantSiteUrl(company.slug)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-gray-400 font-mono hover:text-gray-600"
                  >
                    {company.slug}.{TENANT_ROOT_DOMAIN}
                  </a>
                </div>
                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded text-xs font-medium border ${STATUS_STYLE[status] ?? STATUS_STYLE.active}`}
                >
                  {status.replace('_', ' ')}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-gray-600">
                <span>
                  <span className={live >= allowance ? 'font-medium text-amber-700' : 'font-medium'}>{live}</span>
                  <span className="text-gray-400"> / {allowance} live</span>
                  {draftCount > 0 && <span className="text-gray-400"> · {draftCount} draft{draftCount === 1 ? '' : 's'}</span>}
                </span>
                {renewal && <span className="text-gray-400">renews {renewal}</span>}
              </div>

              {sub?.deletion_due_at && (
                <p className="mt-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
                  Deletion due — confirm or reactivate on the Companies page.
                </p>
              )}

              <div className="mt-4 flex gap-2">
                <a
                  href={tenantAdminUrl(company.slug)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 text-xs font-medium bg-gray-900 text-white rounded hover:bg-gray-800 transition-colors"
                >
                  Open admin
                </a>
                <a
                  href={tenantSiteUrl(company.slug)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 text-xs font-medium border border-gray-300 text-gray-700 rounded hover:bg-gray-50 transition-colors"
                >
                  Public site
                </a>
                <Link
                  href="/admin/company"
                  className="px-3 py-1.5 text-xs font-medium border border-gray-300 text-gray-700 rounded hover:bg-gray-50 transition-colors"
                >
                  Billing
                </Link>
              </div>
            </div>
          )
        })}
        {tenants.length === 0 && (
          <p className="text-sm text-gray-400">No companies yet — create the first one on the Companies page.</p>
        )}
      </div>
    </div>
  )
}
