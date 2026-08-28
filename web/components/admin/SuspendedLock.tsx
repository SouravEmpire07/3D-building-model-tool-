'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/client'

/**
 * Full-screen lock shown to a COMPANY admin whose subscription is suspended or
 * canceled. Rendered by the admin layout in place of the entire admin shell,
 * so a live session cannot navigate anywhere — stronger than a one-time
 * logout. RLS still protects the data regardless.
 */
export default function SuspendedLock({ companyName }: { companyName: string }) {
  const router = useRouter()
  const [signingOut, setSigningOut] = useState(false)

  async function handleSignOut() {
    setSigningOut(true)
    const supabase = createBrowserClient()
    await supabase.auth.signOut()
    router.replace('/admin/login')
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-6">
      <div className="max-w-md w-full bg-white rounded-lg border border-gray-200 p-8 space-y-4 text-center">
        <div className="mx-auto w-12 h-12 rounded-full bg-red-50 flex items-center justify-center">
          <svg className="w-6 h-6 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
          </svg>
        </div>
        <h1 className="text-lg font-semibold text-gray-900">Subscription expired</h1>
        <p className="text-sm text-gray-600">
          The subscription for <span className="font-medium">{companyName}</span> is inactive, so the
          public site is paused and the dashboard is locked. All your projects, plots and leads are
          safe — renew and everything comes back exactly as it was.
        </p>
        <p className="text-sm text-gray-600">
          To renew, contact us at{' '}
          <a href="mailto:business@xploresft.com" className="font-medium text-gray-900 underline">
            business@xploresft.com
          </a>
          .
        </p>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="mt-2 px-5 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 transition-colors"
        >
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </div>
  )
}
