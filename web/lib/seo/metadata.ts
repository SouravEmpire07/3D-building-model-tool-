import type { Metadata } from 'next'
import type { TenantSeo } from './site'

/**
 * Consistent per-route metadata (title, description, canonical, OG, Twitter),
 * built against one tenant's origin and brand.
 *
 * - `title` is the page-specific text; the [company] layout's title template
 *   appends " | <legal name>" for the <title> tag. Set `absoluteTitle` to opt
 *   out (e.g. a homepage that already includes the brand).
 * - Omit `images` on routes that have an `opengraph-image` file — Next merges
 *   the generated image automatically.
 */
export function buildMetadata(
  tenant: TenantSeo,
  opts: {
    title: string
    description: string
    path: string
    keywords?: readonly string[]
    images?: string[]
    /** Slug of the project whose OG card to show; omit for a company-level card. */
    ogProject?: string
    absoluteTitle?: boolean
    noIndex?: boolean
  },
): Metadata {
  const canonical = tenant.url(opts.path)
  const ogTitle = opts.absoluteTitle ? opts.title : `${opts.title} | ${tenant.brand.legalName}`
  // Explicit images win; otherwise fall back to the tenant's generated OG card.
  // (File-convention opengraph-image can't be used with the middleware-rewrite
  // tenancy model — Next would build its URL from the internal /[company] path.)
  const images = opts.images?.map((i) => tenant.url(i)) ?? [tenant.ogImage(opts.ogProject)]

  return {
    title: opts.absoluteTitle ? { absolute: opts.title } : opts.title,
    description: opts.description,
    ...(opts.keywords ? { keywords: [...opts.keywords] } : {}),
    alternates: { canonical },
    openGraph: {
      title: ogTitle,
      description: opts.description,
      url: canonical,
      siteName: tenant.brand.legalName,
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
