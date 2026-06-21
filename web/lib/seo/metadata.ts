import type { Metadata } from 'next'
import { BRAND, absoluteUrl } from './site'

/**
 * Consistent per-route metadata (title, description, canonical, OG, Twitter).
 *
 * - `title` is the page-specific text; the root layout's title template appends
 *   " | NAVA by Xsquared" for the <title> tag. Set `absoluteTitle` to opt out
 *   (e.g. the homepage, which already includes the brand).
 * - Omit `images` on routes that have an `opengraph-image` file — Next merges
 *   the generated image automatically.
 */
export function buildMetadata(opts: {
  title: string
  description: string
  path: string
  keywords?: readonly string[]
  images?: string[]
  absoluteTitle?: boolean
  noIndex?: boolean
}): Metadata {
  const canonical = absoluteUrl(opts.path)
  const ogTitle = opts.absoluteTitle ? opts.title : `${opts.title} | ${BRAND.legalName}`
  const images = opts.images?.map((i) => absoluteUrl(i))

  return {
    title: opts.absoluteTitle ? { absolute: opts.title } : opts.title,
    description: opts.description,
    ...(opts.keywords ? { keywords: [...opts.keywords] } : {}),
    alternates: { canonical },
    openGraph: {
      title: ogTitle,
      description: opts.description,
      url: canonical,
      siteName: BRAND.legalName,
      locale: 'en_IN',
      type: 'website',
      ...(images ? { images } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: ogTitle,
      description: opts.description,
      ...(images ? { images } : {}),
    },
    ...(opts.noIndex ? { robots: { index: false, follow: false } } : {}),
  }
}
