import { redirect } from 'next/navigation'

interface PageProps {
  params: Promise<{ id: string; plot_id: string }>
}

export default async function LegacyEditPlotPage({ params }: PageProps) {
  const { id, plot_id } = await params
  redirect(`/admin/projects/${id}/plots/${plot_id}`)
}
