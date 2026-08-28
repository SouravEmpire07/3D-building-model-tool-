import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'
import { companySlugFromHost, companyOrigin, isMarketingHost } from '@/lib/tenant'
import { MARKETING_ORIGIN } from '@/lib/seo/site'

// robots.txt is served on every tenant host (it bypasses the tenant proxy).
// Point each host's sitemap + canonical host at that same tenant origin so a
// crawler fetching nava.xploresft.com/robots.txt gets nava's sitemap, not the
// default host's.
export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get('host')
  const origin = isMarketingHost(host) ? MARKETING_ORIGIN : companyOrigin(companySlugFromHost(host))

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Keep the admin tools and internal API endpoints out of the index;
        // crawlers never need them and they would waste crawl budget.
        disallow: ['/admin', '/api/'],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  }
}
