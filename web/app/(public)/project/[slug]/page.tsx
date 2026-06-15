import { createStaticClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { AnimationsProvider } from '@/components/providers/AnimationsProvider'
import ProjectLandingClient from '@/components/map/ProjectLandingClient'
import { getCompanyLogos } from '@/lib/company'

// ISR: brochure content (name, hero, tiles) changes rarely — cache and refresh per minute.
// Empty generateStaticParams opts the route into on-demand ISR: each slug is
// rendered once on first request, then served from cache.
export const revalidate = 60

export function generateStaticParams() {
  return []
}

interface Params {
  slug: string
}

export default async function ProjectLandingPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params
  const supabase = createStaticClient()

  const [{ data: project }, logos] = await Promise.all([
    supabase
      .from('projects')
      .select('id, name, slug, hero_image_url, tile_images, floating_plane_image_url')
      .eq('slug', slug)
      .eq('is_published', true)
      .single(),
    getCompanyLogos(),
  ])

  if (!project) notFound()

  const tilePhotos = Array.isArray(project.tile_images)
    ? (project.tile_images as string[])
    : []

  return (
    <AnimationsProvider>
      <ProjectLandingClient
        projectName={project.name}
        projectSlug={project.slug}
        heroImageUrl={project.hero_image_url ?? undefined}
        floatingPlaneImageUrl={project.floating_plane_image_url ?? undefined}
        photos={tilePhotos}
        logoDark={logos.logoDark}
        xsquaredLogo={logos.xsquared}
      />
    </AnimationsProvider>
  )
}
