'use client'

import { useState, useEffect, useCallback, memo } from 'react'

interface GalleryImage {
  id: string
  image_url: string
  display_order: number
}

interface Props {
  images: GalleryImage[]
}

function Gallery({ images }: Props) {
  const [activeIndex, setActiveIndex] = useState(0)

  const prev = useCallback(() => {
    setActiveIndex((i) => (i === 0 ? images.length - 1 : i - 1))
  }, [images.length])

  const next = useCallback(() => {
    setActiveIndex((i) => (i === images.length - 1 ? 0 : i + 1))
  }, [images.length])

  // Keyboard navigation
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowLeft') prev()
      else if (e.key === 'ArrowRight') next()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [prev, next])

  // Preload adjacent images
  useEffect(() => {
    const indices = [
      (activeIndex + 1) % images.length,
      (activeIndex - 1 + images.length) % images.length,
    ]
    indices.forEach((i) => {
      if (images[i]) {
        const img = new Image()
        img.src = images[i].image_url
      }
    })
  }, [activeIndex, images])

  if (images.length === 0) {
    return (
      <div className="aspect-video bg-neutral-100 flex items-center justify-center rounded-lg">
        <span className="text-neutral-400 text-sm">No images available</span>
      </div>
    )
  }

  const current = images[activeIndex]

  return (
    <div className="space-y-3">
      {/* Main image */}
      <div className="relative aspect-video bg-neutral-100 rounded-lg overflow-hidden group">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={current.id}
          src={current.image_url}
          alt={`Plot image ${activeIndex + 1}`}
          className="w-full h-full object-cover"
        />

        {images.length > 1 && (
          <>
            <button
              onClick={prev}
              aria-label="Previous image"
              className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center transition-colors opacity-70 sm:opacity-0 sm:group-hover:opacity-100"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              onClick={next}
              aria-label="Next image"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center transition-colors opacity-70 sm:opacity-0 sm:group-hover:opacity-100"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            {/* Counter */}
            <div className="absolute bottom-3 right-3 bg-black/50 text-white text-xs px-2.5 py-1 rounded-full">
              {activeIndex + 1} / {images.length}
            </div>
          </>
        )}
      </div>

      {/* Thumbnail strip */}
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1 snap-x snap-mandatory" style={{ WebkitOverflowScrolling: 'touch' }}>
          {images.map((img, i) => (
            <button
              key={img.id}
              onClick={() => setActiveIndex(i)}
              className={`relative flex-shrink-0 w-16 h-16 rounded overflow-hidden transition-opacity ${
                i === activeIndex ? 'ring-2 ring-neutral-900 opacity-100' : 'opacity-60 hover:opacity-90'
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.image_url} alt={`Thumbnail ${i + 1}`} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default memo(Gallery)
