import type { Metadata } from 'next';
import type { TenantSeo } from './site';

/**
 * One place that builds title / description / canonical / OpenGraph / Twitter
 * for a public route, against one tenant's origin and brand.
 *
 * - `title` is the page-specific text. The [company] layout sets a title
 *   template that appends " · <legal name>", so don't repeat the brand here.
 *   `absoluteTitle` opts out (the company landing already names the brand).
 * - `path` is the PUBLIC path — `/aster-grove/plan`, never the internal
 *   `/{company}/aster-grove/plan`. `tenant.url()` puts it on the tenant origin.
 * - Leave `images` unset to fall back to the tenant's generated OG card from
 *   /api/og. There is no file-convention opengraph-image in this app; see the
 *   note in lib/seo/site.ts for why it cannot work under the proxy rewrite.
 */
export function buildMetadata(
  tenant: TenantSeo,
  opts: {
    title: string;
    description: string;
    path: string;
    keywords?: readonly string[];
    images?: string[];
    /** Slug of the project whose OG card to show; omit for the company card. */
    ogProject?: string;
    absoluteTitle?: boolean;
    noIndex?: boolean;
  },
): Metadata {
  const canonical = tenant.url(opts.path);
  const ogTitle = opts.absoluteTitle ? opts.title : `${opts.title} · ${tenant.legalName}`;
  const images = opts.images?.map((i) => tenant.url(i)) ?? [tenant.ogImage(opts.ogProject)];

  return {
    title: opts.absoluteTitle ? { absolute: opts.title } : opts.title,
    description: opts.description,
    ...(opts.keywords?.length ? { keywords: [...opts.keywords] } : {}),
    alternates: { canonical },
    openGraph: {
      title: ogTitle,
      description: opts.description,
      url: canonical,
      siteName: tenant.legalName,
      locale: 'en_IN',
      type: 'website',
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title: ogTitle,
      description: opts.description,
      images,
    },
    ...(opts.noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}

/**
 * Metadata for a request whose company or project row could not be resolved.
 * The page itself calls notFound(); this only stops the tab reading "BookSFT".
 */
export function notFoundMetadata(title = 'Not found'): Metadata {
  return { title: { absolute: title }, robots: { index: false, follow: false } };
}
