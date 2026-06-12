'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import FileUpload from './FileUpload'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Tables } from '@/types/database'

type CompanySettings = Tables<'company_settings'>

interface Props {
  settings: CompanySettings | null
}

export default function CompanyForm({ settings }: Props) {
  const router = useRouter()
  const [logoDark, setLogoDark] = useState<string | null>(settings?.company_logo_url ?? null)
  const [logoWhite, setLogoWhite] = useState<string | null>(settings?.company_logo_white_url ?? null)
  const [xsquared, setXsquared] = useState<string | null>(settings?.xsquared_logo_url ?? null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  // Append a cache-busting token so replacing a logo at the same storage path
  // is reflected immediately instead of serving the CDN-cached old image.
  const bust = (url: string) => `${url}?v=${Date.now()}`

  async function handleSave() {
    setSaving(true)
    setError(null)
    const supabase = createBrowserClient()
    const { error: err } = await supabase
      .from('company_settings')
      .update({
        company_logo_url: logoDark,
        company_logo_white_url: logoWhite,
        xsquared_logo_url: xsquared,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1)

    setSaving(false)
    if (err) {
      setError(err.message)
      return
    }
    setToast('Branding saved')
    setTimeout(() => setToast(null), 3000)
    router.refresh()
  }

  return (
    <div className="max-w-2xl space-y-8">
      <p className="text-sm text-gray-500">
        These logos replace the default NAVA marks everywhere on the public site — the landing page,
        the map top bar, the map pins, and project pages.
      </p>

      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-3">
        <div>
          <h2 className="text-sm font-medium text-gray-800">Company Logo</h2>
          <p className="text-xs text-gray-400">Dark mark for light backgrounds (headers, map top bar).</p>
        </div>
        {logoDark && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoDark} alt="Company logo" className="h-12 w-auto object-contain bg-gray-50 border border-gray-200 rounded px-3 py-2" />
        )}
        <FileUpload
          label=""
          bucket="project-media"
          storagePath="branding/company-logo.png"
          accept="image/*"
          onUpload={(url) => setLogoDark(bust(url))}
        />
      </section>

      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-3">
        <div>
          <h2 className="text-sm font-medium text-gray-800">Company Logo — White / Mono</h2>
          <p className="text-xs text-gray-400">Light mark for dark backgrounds and the colored map pin.</p>
        </div>
        {logoWhite && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoWhite} alt="Company logo (white)" className="h-12 w-auto object-contain bg-gray-800 border border-gray-700 rounded px-3 py-2" />
        )}
        <FileUpload
          label=""
          bucket="project-media"
          storagePath="branding/company-logo-white.png"
          accept="image/*"
          onUpload={(url) => setLogoWhite(bust(url))}
        />
      </section>

      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-3">
        <div>
          <h2 className="text-sm font-medium text-gray-800">Sublogo</h2>
          <p className="text-xs text-gray-400">Shown in the lockup. Leave empty to use the text fallback.</p>
        </div>
        {xsquared && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={xsquared} alt="XSquared logo" className="h-10 w-auto object-contain bg-gray-50 border border-gray-200 rounded px-3 py-2" />
        )}
        <FileUpload
          label=""
          bucket="project-media"
          storagePath="branding/xsquared.png"
          accept="image/*"
          onUpload={(url) => setXsquared(bust(url))}
        />
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 transition-colors"
        >
          {saving ? 'Saving…' : 'Save Branding'}
        </button>
      </div>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-lg text-sm text-white bg-gray-900 shadow-lg">
          {toast}
        </div>
      )}
    </div>
  )
}
