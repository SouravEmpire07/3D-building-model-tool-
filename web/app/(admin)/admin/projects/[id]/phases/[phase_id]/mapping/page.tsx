import { redirect } from 'next/navigation'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function LegacyMappingPage({ params }: PageProps) {
  const { id } = await params
  redirect(`/admin/projects/${id}/mapping`)
}
