import PublicLayoutClient from './layout-client'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, organizationJsonLd, websiteJsonLd } from '@/lib/seo/jsonld'
import { getCompanyLogos } from '@/lib/company'

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const logos = await getCompanyLogos()

  return (
    <>
      {/* Warm up connections to external services for faster asset loading */}
      <link rel="preconnect" href="https://etwzcmtqprtoczxdkxga.supabase.co" crossOrigin="anonymous" />
      <link rel="preconnect" href="https://api.maptiler.com" crossOrigin="anonymous" />
      {/* Site-wide entity graph: who NAVA is + the website itself. Renders on
          every public page so search engines resolve a single brand entity. */}
      <JsonLd data={jsonLdGraph(organizationJsonLd({ logo: logos.logoDark }), websiteJsonLd())} />
      <main>{children}</main>
      <PublicLayoutClient />
    </>
  )
}
