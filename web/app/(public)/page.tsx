import { createStaticClient } from '@/lib/supabase/server'
import { AnimationsProvider } from '@/components/providers/AnimationsProvider'
import NavaLandingClient from '@/components/map/NavaLandingClient'
import { getCompanyLogos } from '@/lib/company'

// ISR: serve from the static cache, refresh in the background at most once a minute
export const revalidate = 60

export default async function NavaLandingPage() {
  const supabase = createStaticClient()

  const [{ data: projects }, logos] = await Promise.all([
    supabase
      .from('projects')
      .select('id, name, slug, description, hero_image_url')
      .eq('is_published', true)
      .order('created_at', { ascending: true }),
    getCompanyLogos(),
  ])

  return (
    <AnimationsProvider>
      <NavaLandingClient projects={projects ?? []} logoWhite={logos.logoWhite} xsquaredLogo={logos.xsquared} />
    </AnimationsProvider>
  )
}
