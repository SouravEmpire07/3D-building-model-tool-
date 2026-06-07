import { createServerClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'

interface Params {
  slug: string
}

export default async function ProjectRootPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params
  const supabase = await createServerClient()

  const { data: project } = await supabase
    .from('projects')
    .select('id')
    .eq('slug', slug)
    .eq('is_published', true)
    .single()

  if (!project) notFound()

  const { data: firstPhase } = await supabase
    .from('phases')
    .select('display_order')
    .eq('project_id', project.id)
    .order('display_order', { ascending: true })
    .limit(1)
    .single()

  if (!firstPhase) notFound()

  redirect(`/project/${slug}/phase/${firstPhase.display_order}`)
}
