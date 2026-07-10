'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Document, Page, pdfjs } from 'react-pdf'

// Worker is served from our own origin (bundled), so CSP `worker-src 'self'` allows it.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()

interface Props {
  url: string
  title: string
  onClose: () => void
  onDownload: () => void
}

// Cap the rendered page width so large screens don't render needlessly huge canvases.
const MAX_PAGE_WIDTH = 900

export default function PdfViewer({ url, title, onClose, onDownload }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [numPages, setNumPages] = useState(0)
  const [pageWidth, setPageWidth] = useState(0)
  const [failed, setFailed] = useState(false)

  // Lock the page behind the viewer so touch-scrolling never leaks to the body.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  // Esc to close.
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Fit each page to the scroll container's width (responsive; re-measures on resize).
  useEffect(() => {
    function measure() {
      const el = scrollRef.current
      if (!el) return
      // 16px horizontal padding on each side of the scroll area.
      const w = Math.min(el.clientWidth - 32, MAX_PAGE_WIDTH)
      setPageWidth(w > 0 ? w : 0)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  const onLoadSuccess = useCallback(({ numPages }: { numPages: number }) => {
    setNumPages(numPages)
    setFailed(false)
  }, [])

  // Stable options object so react-pdf doesn't refetch on every render.
  const file = useMemo(() => ({ url }), [url])

  // Render through a portal on <body>: an ancestor of this component carries a CSS
  // transform (the tab fade animation), which would otherwise make `position: fixed`
  // resolve against that box instead of the viewport — trapping the overlay.
  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex bg-black/80 sm:items-center sm:justify-center sm:p-4 md:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="flex w-full h-full flex-col overflow-hidden bg-neutral-100 shadow-2xl sm:h-[94vh] sm:w-full sm:max-w-4xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Toolbar */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200 bg-white px-4 py-3">
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-800">
            {title}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={onDownload}
              className="flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs text-neutral-600 transition-colors hover:bg-neutral-50"
            >
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              <span className="hidden sm:inline">Download</span>
            </button>
            <button
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-neutral-100"
            >
              <svg className="h-4 w-4 text-neutral-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Scrollable page stack — this is the only scroll region (body is locked). */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto overscroll-contain px-4 py-4"
          style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y', scrollbarWidth: 'thin' }}
        >
          <Document
            file={file}
            onLoadSuccess={onLoadSuccess}
            onLoadError={() => setFailed(true)}
            loading={<ViewerMessage>Loading document…</ViewerMessage>}
            error={<ViewerMessage>Could not display this document.</ViewerMessage>}
            className="flex flex-col items-center gap-4"
          >
            {pageWidth > 0 &&
              Array.from({ length: numPages }, (_, i) => (
                <Page
                  key={i}
                  pageNumber={i + 1}
                  width={pageWidth}
                  renderTextLayer={false}
                  renderAnnotationLayer={false}
                  className="overflow-hidden rounded-md bg-white shadow-lg"
                  loading={
                    <div
                      className="rounded-md bg-white shadow-lg"
                      style={{ width: pageWidth, height: pageWidth * 1.414 }}
                    />
                  }
                />
              ))}
          </Document>

          {failed && (
            <div className="mt-4 text-center">
              <button
                onClick={onDownload}
                className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
              >
                Download instead
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

function ViewerMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-40 items-center justify-center text-sm text-neutral-500">
      {children}
    </div>
  )
}
