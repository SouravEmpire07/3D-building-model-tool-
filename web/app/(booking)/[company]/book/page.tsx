import { notFound } from 'next/navigation'
import BookPageClient from '@/components/book/BookPageClient'
import { getCompanyBySlug, companyLogos } from '@/lib/company'

interface Params {
  company: string
}

export default async function BookPage({ params }: { params: Promise<Params> }) {
  const { company: companySlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) notFound()

  const logos = companyLogos(company)

  return <BookPageClient brandName={company.name} logoUrl={logos.logoDark} />
}
