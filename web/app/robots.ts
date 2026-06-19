import type { MetadataRoute } from 'next'
import { SITE_URL, absoluteUrl } from '@/lib/seo/site'

export default function robots(): MetadataRoute.Robots {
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
    sitemap: absoluteUrl('/sitemap.xml'),
    host: SITE_URL,
  }
}
