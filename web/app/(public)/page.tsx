import { createServerClient } from '@/lib/supabase/server'
import LandingClient from '@/components/map/LandingClient'

export const dynamic = 'force-dynamic'

export default async function LandingPage() {
  const supabase = await createServerClient()

  const { data: project } = await supabase
    .from('projects')
    .select('name, site_plan_image_url')
    .eq('is_published', true)
    .order('created_at')
    .limit(1)
    .single()

  return (
    <LandingClient
      projectName={project?.name ?? 'MANCHANBALE'}
      sitePlanImageUrl={project?.site_plan_image_url ?? undefined}
    />
  )
}

