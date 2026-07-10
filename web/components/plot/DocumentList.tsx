'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'

// pdf.js is heavy and browser-only — load it lazily, only when a doc is opened.
const PdfViewer = dynamic(() => import('./PdfViewer'), { ssr: false })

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
      // plot-docs is a private bucket — the signed URL is minted server-side
      // (service role, gated on the plot's project being published).
      const res = await fetch(`/api/plot-docs/${doc.id}`)
      if (!res.ok) {
        setError('Could not open document. Please try again.')
        return
      }
      const { url } = (await res.json()) as { url?: string }
      if (!url) {
        setError('Could not open document. Please try again.')
        return
      }

      setPdfUrl(url)
      setViewingDoc(doc)
    } catch {
      setError('Could not open document. Please try again.')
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

  // Close the popup on Escape.
  useEffect(() => {
    if (!pdfUrl) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') closeViewer()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pdfUrl])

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

      {/* PDF viewer — full-screen on phones, large centered popup on desktop.
          Renders pages with pdf.js so scrolling works reliably on mobile. */}
      {pdfUrl && viewingDoc && (
        <PdfViewer
          url={pdfUrl}
          title={viewingDoc.display_name}
          onClose={closeViewer}
          onDownload={handleDownload}
        />
      )}
    </section>
  )
}
