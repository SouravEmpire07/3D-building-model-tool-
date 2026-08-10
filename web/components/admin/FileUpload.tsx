'use client'

import { useState, useRef } from 'react'

interface FileUploadProps {
  label: string
  bucket: string
  storagePath: string
  /** Tenant isolation: every upload is namespaced under `{companyId}/…`. The
   *  server independently checks a non-super admin only writes under their own
   *  company's prefix, so this is the target company (own, or any for supers). */
  companyId: string
  accept?: string
  currentUrl?: string | null
  /** Set true for private buckets (e.g. plot-docs). onUpload receives the
   *  storage path instead of a public URL; the "View" link is hidden. */
  isPrivate?: boolean
  /** Small helper line under the upload button (e.g. recommended resolution). */
  hint?: string
  onUpload: (urlOrPath: string) => void
  /** When set, an uploaded file shows a Remove button. Clearing only updates
   *  the caller's form state — the storage object stays (fixed paths are
   *  overwritten on re-upload); the caller persists the null on save. */
  onRemove?: () => void
}

export default function FileUpload({
  label,
  bucket,
  storagePath,
  companyId,
  accept,
  currentUrl,
  isPrivate = false,
  hint,
  onUpload,
  onRemove,
}: FileUploadProps) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploadedValue, setUploadedValue] = useState<string | null>(currentUrl ?? null)
  const inputRef = useRef<HTMLInputElement>(null)

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setError(null)
    setUploading(true)

    // Namespace under the company so uploads are tenant-isolated (the server
    // enforces that a non-super admin can only write under their own prefix).
    const fullPath = `${companyId}/${storagePath}`

    try {
      const res = await fetch('/api/storage/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bucket,
          path: fullPath,
          content_type: file.type,
        }),
        credentials: 'include',
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error ?? 'Failed to get upload URL')
      }

      const { upload_url, public_url } = await res.json()

      const putRes = await fetch(upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      })

      if (!putRes.ok) throw new Error('Upload to storage failed')

      // Private buckets have no public_url — store the (full) storage path instead
      const result = isPrivate ? fullPath : (public_url as string)
      setUploadedValue(result)
      onUpload(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const displayName = uploadedValue ? uploadedValue.split('/').pop() : null

  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>

      {uploadedValue && (
        <div className="mb-2 flex items-center gap-2 px-3 py-2 bg-gray-50 border border-gray-200 rounded-md">
          <span className="text-xs text-gray-500 truncate flex-1">{displayName}</span>
          {!isPrivate && (
            <a
              href={uploadedValue}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-gray-900 hover:underline shrink-0"
            >
              View
            </a>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={() => {
                setUploadedValue(null)
                onRemove()
              }}
              disabled={uploading}
              className="text-xs font-medium text-red-600 hover:underline shrink-0 disabled:opacity-50"
            >
              Remove
            </button>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => !uploading && inputRef.current?.click()}
        disabled={uploading}
        className="flex items-center justify-center w-full px-4 py-3 border-2 border-dashed border-gray-300 rounded-md text-sm text-gray-500 hover:border-gray-400 hover:text-gray-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {uploading ? 'Uploading…' : uploadedValue ? 'Replace file' : 'Click to upload'}
      </button>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={handleFileChange}
        className="hidden"
        disabled={uploading}
      />

      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}
