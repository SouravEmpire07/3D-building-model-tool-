import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import PublicLayoutClient from './layout-client'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, organizationJsonLd, websiteJsonLd } from '@/lib/seo/jsonld'
import { getCompanyBySlug, companyLogos, isCompanyActive } from '@/lib/company'
import { tenantSeoFor, locationLabel } from '@/lib/seo/site'
import PausedSite from '@/components/PausedSite'

// The tenant gate: every public route lives under this segment. proxy.ts maps
// the request host to a company slug and rewrites here — the slug never shows
// in the visible URL. Unknown slug → 404 for the whole subtree.

interface Params {
  company: string
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { company: companySlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) return { title: 'Not found', robots: { index: false, follow: false } }

  const tenant = tenantSeoFor(company)
  const loc = locationLabel(tenant.location)
  const title = `${tenant.brand.legalName} — ${tenant.brand.tagline}`
  const description =
    `${tenant.brand.legalName} — ${tenant.brand.tagline}.` +
    `${loc ? ` Gated plotted developments in ${loc}.` : ''}` +
    ' Browse the live plot-availability map, see pricing, and book a free guided site visit.'

  return {
    metadataBase: new URL(tenant.origin),
    title: {
      default: title,
      template: `%s | ${tenant.brand.legalName}`,
    },
    description,
    applicationName: tenant.brand.legalName,
    keywords: [...tenant.keywords],
    publisher: tenant.brand.legalName,
    category: 'Real Estate',
    // NOTE: no canonical here on purpose — `alternates` is inherited by child
    // routes, so a layout canonical would point every subpage at "/". Each
    // route sets its own canonical via buildMetadata().
    openGraph: {
      type: 'website',
      siteName: tenant.brand.legalName,
      locale: 'en_IN',
      url: tenant.origin,
      title,
      description,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  }
}

export default async function PublicLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<Params>
}) {
  const { company: companySlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) notFound()

  // Subscription gate: a suspended/canceled tenant's whole public site pauses.
  if (!(await isCompanyActive(company.id))) {
    return <PausedSite companyName={company.name} />
  }

  const tenant = tenantSeoFor(company)
  const logos = companyLogos(company)

  return (
    <>
      {/* Warm up connections to external services for faster asset loading */}
      <link rel="preconnect" href="https://etwzcmtqprtoczxdkxga.supabase.co" crossOrigin="anonymous" />
      <link rel="preconnect" href="https://api.maptiler.com" crossOrigin="anonymous" />
      {/* Site-wide entity graph: who this company is + the website itself.
          Renders on every public page so search engines resolve a single
          brand entity per tenant. */}
      <JsonLd data={jsonLdGraph(organizationJsonLd(tenant, { logo: logos.logoDark }), websiteJsonLd(tenant))} />
      <main>{children}</main>
      <PublicLayoutClient />
    </>
  )
}
