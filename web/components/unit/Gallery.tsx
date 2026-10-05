'use client';

import Image from 'next/image';
import { useState } from 'react';

/**
 * Public image gallery: one main frame plus a thumbnail strip. Images are
 * served through next/image (fill + sizes + quality ≤ 75) so Vercel delivers
 * resized AVIF/WebP. Photos only — SVG is not optimised by next/image.
 */

export interface GalleryImage {
  url: string;
  alt?: string | null;
}

interface Props {
  images: GalleryImage[];
  /** Alt-text fallback and the carousel's accessible name. */
  title?: string;
  /** CSS aspect-ratio of the main frame. */
  aspect?: string;
}

export default function Gallery({ images, title = 'Photo', aspect = '4 / 3' }: Props) {
  const [index, setIndex] = useState(0);
  const count = images.length;
  if (!count) return null;

  // Clamp rather than sync in an effect: the list can shrink between renders.
  const current = Math.min(index, count - 1);
  const image = images[current];
  const go = (d: number) => setIndex((current + d + count) % count);

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  }

  return (
    <figure
      className="m-0"
      tabIndex={count > 1 ? 0 : -1}
      onKeyDown={onKey}
      aria-roledescription="carousel"
      aria-label={title}
    >
      <div
        className="relative w-full overflow-hidden rounded-lg bg-[color:var(--color-paper-2)]"
        style={{ aspectRatio: aspect }}
      >
        <Image
          key={image.url}
          src={image.url}
          alt={image.alt ?? `${title} ${current + 1} of ${count}`}
          fill
          sizes="(min-width: 1024px) 768px, 100vw"
          quality={72}
          priority={current === 0}
          className="object-cover"
        />

        {count > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => go(-1)}
              className="panel absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center hover:bg-white"
            >
              <Chevron dir="left" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => go(1)}
              className="panel absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center hover:bg-white"
            >
              <Chevron dir="right" />
            </button>
            <span className="panel mono absolute bottom-2 right-2 px-2 py-0.5 text-[11px]">
              {current + 1} / {count}
            </span>
          </>
        )}
      </div>

      {count > 1 && (
        <ul className="m-0 mt-2 flex list-none gap-2 overflow-x-auto p-0 pb-1" role="tablist">
          {images.map((img, i) => (
            <li key={`${img.url}-${i}`} className="shrink-0">
              <button
                type="button"
                role="tab"
                aria-selected={i === current}
                aria-label={`Photo ${i + 1}`}
                onClick={() => setIndex(i)}
                className={`relative block h-16 w-20 overflow-hidden rounded-md border-2 transition ${
                  i === current
                    ? 'border-[color:var(--color-accent)]'
                    : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              >
                <Image src={img.url} alt="" fill sizes="80px" quality={60} className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {dir === 'left' ? <path d="M15 18l-6-6 6-6" /> : <path d="M9 6l6 6-6 6" />}
    </svg>
  );
}
