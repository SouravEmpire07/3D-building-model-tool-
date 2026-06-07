'use client'

import { useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'

interface Doc {
  id: string
  display_name: string
  file_url: string
}

interface Props {
  documents: Doc[]
}

export default function DocumentList({ documents }: Props) {
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [viewingDoc, setViewingDoc] = useState<Doc | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleDocumentClick(doc: Doc) {
    setLoadingId(doc.id)
    setError(null)

    try {
      const supabase = createBrowserClient()
      const { data, error: signError } = await supabase.storage
        .from('plot-docs')
        .createSignedUrl(doc.file_url, 300)

      if (signError || !data?.signedUrl) {
        setError('Could not open document. Please try again.')
        return
      }

      setPdfUrl(data.signedUrl)
      setViewingDoc(doc)
    } finally {
      setLoadingId(null)
    }
  }

  function handleDownload() {
    if (!pdfUrl || !viewingDoc) return
    const a = document.createElement('a')
    a.href = pdfUrl
    a.download = viewingDoc.display_name + '.pdf'
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    a.click()
  }

  function closeViewer() {
    setPdfUrl(null)
    setViewingDoc(null)
  }

  if (documents.length === 0) return null

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold text-neutral-900">Documents</h2>

      <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl overflow-hidden">
        {documents.map((doc) => (
          <button
            key={doc.id}
            onClick={() => handleDocumentClick(doc)}
            disabled={loadingId === doc.id}
            className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-neutral-50 transition-colors text-left disabled:opacity-60"
          >
            <svg
              className="w-5 h-5 text-neutral-400 flex-shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            <span className="flex-1 text-sm text-neutral-700">{doc.display_name}</span>
            {loadingId === doc.id ? (
              <svg className="w-4 h-4 text-neutral-400 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth={4} />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            ) : (
              <svg
                className="w-4 h-4 text-neutral-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            )}
          </button>
        ))}
      </div>

      {error && (
        <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">{error}</p>
      )}

      {/* PDF viewer modal */}
      {pdfUrl && viewingDoc && (
        <div className="fixed inset-0 z-50 bg-black/70 flex flex-col">
          {/* Toolbar */}
          <div className="flex items-center justify-between px-4 py-3 bg-white border-b border-neutral-200">
            <span className="text-sm font-medium text-neutral-800 truncate max-w-xs">
              {viewingDoc.display_name}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={handleDownload}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-neutral-600 border border-neutral-300 rounded-lg hover:bg-neutral-50 transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Download
              </button>
              <button
                onClick={closeViewer}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-neutral-100 transition-colors"
                aria-label="Close"
              >
                <svg className="w-4 h-4 text-neutral-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* PDF iframe */}
          <iframe
            src={pdfUrl}
            className="flex-1 w-full border-0"
            title={viewingDoc.display_name}
          />
        </div>
      )}
    </section>
  )
}
