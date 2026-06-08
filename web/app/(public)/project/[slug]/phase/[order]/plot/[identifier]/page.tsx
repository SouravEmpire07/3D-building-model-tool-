import { redirect } from 'next/navigation'

interface Params {
  slug: string
  order: string
  identifier: string
}

export default async function LegacyPlotPage({ params }: { params: Promise<Params> }) {
  const { slug, identifier } = await params
  redirect(`/project/${slug}/plot/${identifier}`)
}
