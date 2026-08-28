import { notFound } from 'next/navigation'
import BookPageClient from '@/components/book/BookPageClient'
import { getCompanyBySlug, companyLogos, isCompanyActive } from '@/lib/company'
import PausedSite from '@/components/PausedSite'

// ISR: this shell only needs the company name + logo; the ?project= param and
// all form state are client-side. Empty generateStaticParams is required or
// `revalidate` is ignored and the route renders dynamically per request.
export const revalidate = 300

export function generateStaticParams() {
  return []
}

interface Params {
  company: string
}

export default async function BookPage({ params }: { params: Promise<Params> }) {
  const { company: companySlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) notFound()

  // /book is its own route group (outside the public layout) → gate it too.
  if (!(await isCompanyActive(company.id))) {
    return <PausedSite companyName={company.name} />
  }

  const logos = companyLogos(company)

  return <BookPageClient brandName={company.name} logoUrl={logos.logoDark} />
}
