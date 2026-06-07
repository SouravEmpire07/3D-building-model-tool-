'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import FileUpload from './FileUpload'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Tables } from '@/types/database'

type Phase = Tables<'phases'>

interface PhaseFormProps {
  phase?: Phase
  projectId: string
  nextDisplayOrder?: number
}

export default function PhaseForm({ phase, projectId, nextDisplayOrder = 1 }: PhaseFormProps) {
  const isEdit = !!phase
  const router = useRouter()

  const [formId] = useState(() =>
    isEdit ? phase!.id : crypto.randomUUID()
  )
  const [name, setName] = useState(phase?.name ?? '')
  const [displayOrder, setDisplayOrder] = useState(
    phase?.display_order ?? nextDisplayOrder
  )
  const [sitePlanUrl, setSitePlanUrl] = useState<string | null>(
    phase?.site_plan_image_url ?? null
  )
  const [sitePlanWidth, setSitePlanWidth] = useState<number | null>(
    phase?.site_plan_width ?? null
  )
  const [sitePlanHeight, setSitePlanHeight] = useState<number | null>(
    phase?.site_plan_height ?? null
  )
  const [brochureUrl, setBrochureUrl] = useState<string | null>(
    phase?.brochure_url ?? null
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function handleSitePlanUpload(publicUrl: string) {
    setSitePlanUrl(publicUrl)
    const img = new window.Image()
    img.onload = () => {
      setSitePlanWidth(img.naturalWidth)
      setSitePlanHeight(img.naturalHeight)
    }
    img.src = publicUrl
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)

    const supabase = createBrowserClient()

    const payload = {
      name: name.trim(),
      display_order: displayOrder,
      project_id: projectId,
      site_plan_image_url: sitePlanUrl,
      site_plan_width: sitePlanWidth,
      site_plan_height: sitePlanHeight,
      brochure_url: brochureUrl,
    }

    try {
      if (isEdit) {
        const { error: err } = await supabase
          .from('phases')
          .update(payload)
          .eq('id', formId)
        if (err) throw err
        router.refresh()
      } else {
        const { error: err } = await supabase
          .from('phases')
          .insert({ id: formId, ...payload })
        if (err) throw err
        router.push(`/admin/projects/${projectId}`)
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Phase Name
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          placeholder="e.g. Phase 1"
          className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Display Order
        </label>
        <input
          type="number"
          value={displayOrder}
          onChange={(e) => setDisplayOrder(parseInt(e.target.value, 10))}
          min={1}
          required
          className="w-28 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
        />
        <p className="mt-1 text-xs text-gray-400">
          URL: /project/[slug]/phase/<span className="font-medium">{displayOrder}</span>
        </p>
      </div>

      <div>
        <FileUpload
          label="Site Plan Image"
          bucket="site-plans"
          storagePath={`${projectId}/${formId}/site-plan.jpg`}
          accept="image/*"
          currentUrl={sitePlanUrl}
          onUpload={handleSitePlanUpload}
        />
        {sitePlanWidth && sitePlanHeight && (
          <p className="mt-1 text-xs text-gray-400">
            Dimensions detected: {sitePlanWidth} × {sitePlanHeight}px
          </p>
        )}
      </div>

      <FileUpload
        label="Phase Brochure (PDF)"
        bucket="brochures"
        storagePath={`${projectId}/${formId}/brochure.pdf`}
        accept=".pdf,application/pdf"
        currentUrl={brochureUrl}
        onUpload={setBrochureUrl}
      />

      {error && (
        <p className="text-sm text-red-600">{error}</p>
      )}

      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Phase'}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="px-5 py-2 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
