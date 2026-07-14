'use client'

import { useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'
import FileUpload from './FileUpload'
import type { Tables } from '@/types/database'

type ProjectDocument = Tables<'project_documents'>

const CATEGORIES = [
  { value: 'legal', label: 'Legal & Approvals' },
  { value: 'layout', label: 'Plot & Layout' },
  { value: 'brochure', label: 'Brochures & Pricing' },
  { value: 'media', label: 'Walkthroughs & Media' },
] as const

const KINDS = [
  { value: 'pdf', label: 'PDF' },
  { value: 'sheet', label: 'Spreadsheet' },
  { value: 'video', label: 'Video' },
  { value: 'image', label: 'Image' },
  { value: 'link', label: 'External link' },
] as const

const ACCEPT: Record<string, string> = {
  pdf: '.pdf,application/pdf',
  sheet: '.xlsx,.xls,.csv',
  video: 'video/*',
  image: 'image/*',
  link: '',
}

interface Props {
  projectId: string
  /** Owning company — namespaces uploads for tenant isolation. */
  companyId: string
  initialDocuments: ProjectDocument[]
}

export default function ProjectDocumentsManager({ projectId, companyId, initialDocuments }: Props) {
  const [docs, setDocs] = useState<ProjectDocument[]>(initialDocuments)
  const [category, setCategory] = useState<string>('legal')
  const [kind, setKind] = useState<string>('pdf')
  const [title, setTitle] = useState('')
  const [meta, setMeta] = useState('')
  const [fileUrl, setFileUrl] = useState('')
  const [uploadKey, setUploadKey] = useState(() => Math.random().toString(36).slice(2))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  function resetForm() {
    setTitle('')
    setMeta('')
    setFileUrl('')
    setUploadKey(Math.random().toString(36).slice(2))
  }

  async function handleAdd() {
    if (!title.trim()) { setError('Title is required.'); return }
    if (!fileUrl.trim()) { setError(kind === 'link' ? 'A URL is required.' : 'Upload a file first.'); return }
    setSaving(true)
    setError(null)

    const supabase = createBrowserClient()
    const nextOrder = docs.filter((d) => d.category === category).length
    const { data, error: insertError } = await supabase
      .from('project_documents')
      .insert({
        project_id: projectId,
        category,
        kind,
        title: title.trim(),
        meta: meta.trim() || null,
        file_url: fileUrl.trim(),
        display_order: nextOrder,
      })
      .select()
      .single()

    setSaving(false)
    if (insertError) { setError(insertError.message); return }
    setDocs((prev) => [...prev, data])
    resetForm()
  }

  async function handleDelete(id: string) {
    setDeletingId(id)
    const supabase = createBrowserClient()
    const { error: delError } = await supabase.from('project_documents').delete().eq('id', id)
    setDeletingId(null)
    if (delError) { setError(delError.message); return }
    setDocs((prev) => prev.filter((d) => d.id !== id))
  }

  return (
    <div className="space-y-6">
      {/* Existing docs grouped by category */}
      <div className="space-y-5">
        {CATEGORIES.map((cat) => {
          const items = docs
            .filter((d) => d.category === cat.value)
            .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
          if (items.length === 0) return null
          return (
            <div key={cat.value}>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400 mb-2">{cat.label}</p>
              <div className="bg-white rounded-lg border border-gray-200 divide-y divide-gray-100">
                {items.map((d) => (
                  <div key={d.id} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 shrink-0">{d.kind}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-gray-900 truncate">{d.title}</p>
                      {d.meta && <p className="text-xs text-gray-400 truncate">{d.meta}</p>}
                    </div>
                    <a href={d.file_url} target="_blank" rel="noopener noreferrer" className="text-xs text-gray-500 hover:text-gray-900 shrink-0">View</a>
                    <button
                      onClick={() => handleDelete(d.id)}
                      disabled={deletingId === d.id}
                      className="text-xs text-gray-400 hover:text-red-600 transition-colors disabled:opacity-50 shrink-0"
                    >
                      {deletingId === d.id ? 'Removing…' : 'Remove'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
        {docs.length === 0 && (
          <p className="text-sm text-gray-400">No documents or media added yet.</p>
        )}
      </div>

      {/* Add form */}
      <div className="bg-gray-50 rounded-lg border border-gray-200 p-4 space-y-3">
        <p className="text-sm font-medium text-gray-700">Add Document / Media</p>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Section</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gray-900"
            >
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Type</label>
            <select
              value={kind}
              onChange={(e) => { setKind(e.target.value); setFileUrl('') }}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gray-900"
            >
              {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs text-gray-500 mb-1">Title</label>
          <input
            type="text"
            placeholder="e.g. RERA Registration Certificate"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
          />
        </div>

        <div>
          <label className="block text-xs text-gray-500 mb-1">Meta — optional</label>
          <input
            type="text"
            placeholder="e.g. PDF · 1.2 MB"
            value={meta}
            onChange={(e) => setMeta(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
          />
        </div>

        {kind === 'link' ? (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Link URL</label>
            <input
              type="url"
              placeholder="https://…"
              value={fileUrl}
              onChange={(e) => setFileUrl(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
        ) : (
          <FileUpload
        companyId={companyId}
            key={uploadKey}
            label="File"
            bucket="project-media"
            storagePath={`${projectId}/${uploadKey}`}
            accept={ACCEPT[kind]}
            onUpload={(url) => setFileUrl(url)}
          />
        )}

        <button
          type="button"
          onClick={handleAdd}
          disabled={saving}
          className="px-4 py-2 text-sm font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800 transition-colors disabled:opacity-50"
        >
          {saving ? 'Adding…' : 'Add'}
        </button>

        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
    </div>
  )
}
