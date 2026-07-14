import { createServerClient } from '@/lib/supabase/server'
import AdminSidebar from '@/components/admin/AdminSidebar'

function billingNotice(
  status: string | undefined,
  periodEnd: string | null | undefined,
): { tone: 'error' | 'warn'; text: string } | null {
  if (status === 'suspended' || status === 'canceled') {
    return { tone: 'error', text: 'Your subscription is inactive — your public site is paused. Contact us to reactivate.' }
  }
  if (status === 'past_due') {
    return { tone: 'warn', text: 'A payment is overdue. Please clear it to keep your site live.' }
  }
  if (status === 'trialing' && periodEnd) {
    const d = new Date(periodEnd).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    return { tone: 'warn', text: `You're on a free trial ending ${d}.` }
  }
  return null
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Render bare (no sidebar, no admin chrome) for the login/MFA pages and for any
  // non-admin session. proxy.ts handles the redirects; this is defense in depth so
  // the admin shell is never assembled for a non-admin. RLS denies data regardless.
  if (!user) {
    return <>{children}</>
  }

  const { data: admin } = await supabase
    .from('admins')
    .select('id, company_id')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle()

  if (!admin) {
    return <>{children}</>
  }

  // Company admins see a billing notice when their subscription needs attention.
  // Super-admins (company_id null) manage status per-company on the Companies page.
  let notice: { tone: 'error' | 'warn'; text: string } | null = null
  if (admin.company_id) {
    const { data: sub } = await supabase
      .from('company_subscriptions')
      .select('status, current_period_end')
      .eq('company_id', admin.company_id)
      .maybeSingle()
    notice = billingNotice(sub?.status, sub?.current_period_end)
  }

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      <AdminSidebar userEmail={user.email ?? ''} />
      <main className="flex-1 overflow-y-auto">
        {notice && (
          <div
            className={`px-6 py-2.5 text-sm font-medium ${
              notice.tone === 'error'
                ? 'bg-red-50 text-red-700 border-b border-red-100'
                : 'bg-amber-50 text-amber-800 border-b border-amber-100'
            }`}
          >
            {notice.text}
          </div>
        )}
        <div className="max-w-6xl mx-auto px-6 py-8">
          {children}
        </div>
      </main>
    </div>
  )
}
