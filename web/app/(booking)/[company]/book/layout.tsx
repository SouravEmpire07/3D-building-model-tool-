import type { Metadata } from 'next'
import { getCompanyBySlug } from '@/lib/company'
import { buildMetadata } from '@/lib/seo/metadata'
import { tenantSeoFor, locationLabel } from '@/lib/seo/site'

interface Params {
  company: string
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { company: companySlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) return { title: 'Not found', robots: { index: false, follow: false } }

  const tenant = tenantSeoFor(company)
  const loc = locationLabel(tenant.location)
  return {
    // The (booking) group sits outside the (public) layout, so it needs its
    // own metadataBase for per-tenant canonical/OG URLs.
    metadataBase: new URL(tenant.origin),
    ...buildMetadata(tenant, {
      title: 'Book a Free Site Visit',
      description: `Book a free, guided site visit with ${tenant.brand.legalName}${loc ? ` — premium plots in ${loc}` : ''}. Pick a weekend slot and our team will host you on site.`,
      path: '/book',
      keywords: tenant.keywords,
    }),
  }
}

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link
        href="https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@500;700&family=Poppins:wght@300;400;500&display=swap"
        rel="stylesheet"
      />
      {children}
    </>
  )
}
