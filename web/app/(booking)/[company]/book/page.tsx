import { notFound } from 'next/navigation'
import BookPageClient from '@/components/book/BookPageClient'
import { getCompanyBySlug, companyLogos, isCompanyActive } from '@/lib/company'
import PausedSite from '@/components/PausedSite'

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
