import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'
import { companySlugFromHost } from '@/lib/tenant'
import { getCompanyBySlug } from '@/lib/company'
import { tenantSeoFor, locationLabel, BRAND } from '@/lib/seo/site'

// PWA manifest is served on every tenant host (bypasses the tenant proxy).
// Resolve the tenant from the Host header so each company gets its own
// name / short_name / description.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const host = (await headers()).get('host')
  const company = await getCompanyBySlug(companySlugFromHost(host))

  let name: string = BRAND.legalName
  let shortName: string = BRAND.name
  let description = `${BRAND.legalName} — ${BRAND.tagline}.`

  if (company) {
    const tenant = tenantSeoFor(company)
    const loc = locationLabel(tenant.location)
    name = tenant.brand.legalName
    shortName = tenant.brand.name
    description = `${tenant.brand.legalName} — ${tenant.brand.tagline}${loc ? ` in ${loc}` : ''}.`
  }

  return {
    name,
    short_name: shortName,
    description,
    start_url: '/',
    display: 'standalone',
    background_color: '#F6F3ED',
    theme_color: '#235E62',
    icons: [{ src: '/icon.png', sizes: 'any', type: 'image/png' }],
  }
}
