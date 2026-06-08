import { redirect } from 'next/navigation'

interface Params {
  slug: string
  order: string
}

export default async function LegacyPhasePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params
  redirect(`/project/${slug}`)
}
