'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/client'
import { TENANT_ROOT_DOMAIN, isValidCompanySlug } from '@/lib/tenant'

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * Platform-owner-only (RLS: companies_admin_insert requires a super admin).
 * Creates the tenant; the company's admin login is provisioned separately
 * (auth user + admins row with this company's id).
 */
export default function CompanyCreateForm() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const effectiveSlug = slugEdited ? slug : slugify(name)
  const slugInvalid = effectiveSlug.length > 0 && !isValidCompanySlug(effectiveSlug)

  async function handleCreate() {
    if (!name.trim() || !effectiveSlug || slugInvalid) {
      setError('Enter a company name and a valid, non-reserved subdomain.')
      return
    }
    setSaving(true)
    setError(null)
    const supabase = createBrowserClient()
    const { error: err } = await supabase
      .from('companies')
      .insert({ name: name.trim(), slug: effectiveSlug })

    setSaving(false)
    if (err) {
      setError(
        err.message.includes('companies_slug')
          ? 'That subdomain is already taken or not allowed.'
          : err.message,
      )
      return
    }
    setName('')
    setSlug('')
    setSlugEdited(false)
    setOpen(false)
    router.refresh()
  }

  if (!open) {
    return (
      <div className="mb-8">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 transition-colors"
        >
          + Add Company
        </button>
      </div>
    )
  }

  return (
    <div className="mb-8 max-w-2xl bg-white rounded-lg border border-gray-200 p-6 space-y-4">
      <div>
        <h2 className="text-sm font-medium text-gray-800">New Company</h2>
        <p className="text-xs text-gray-400">
          The company site goes live at its subdomain the moment it is created. Link an admin
          account to it afterwards (admins.company_id).
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Company Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. NAVA"
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Subdomain</label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={effectiveSlug}
              onChange={(e) => {
                setSlugEdited(true)
                setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
              }}
              className={`w-full px-3 py-2 border rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent ${slugInvalid ? 'border-red-400' : 'border-gray-300'}`}
            />
            <span className="text-xs text-gray-500 font-mono whitespace-nowrap">.{TENANT_ROOT_DOMAIN}</span>
          </div>
          {slugInvalid && <p className="mt-1 text-xs text-red-600">Invalid or reserved subdomain.</p>}
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={handleCreate}
          disabled={saving}
          className="px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 transition-colors"
        >
          {saving ? 'Creating…' : 'Create Company'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="px-4 py-2 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
