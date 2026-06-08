import { createServerClient } from '@/lib/supabase/server'
import dynamicImport from 'next/dynamic'
import type { MapProject } from '@/components/map/MaplibreMap'

export const dynamic = 'force-dynamic'

const MaplibreMap = dynamicImport(() => import('@/components/map/MaplibreMap'), { ssr: false })

export default async function MapPage() {
  const supabase = await createServerClient()

  const { data: projects } = await supabase
    .from('projects')
    .select(`id, name, slug, latitude, longitude, thumbnail_url, plots(status, total_price)`)
    .eq('is_published', true)

  const mapProjects: MapProject[] = (projects ?? []).map((p) => {
    const plots = (p.plots ?? []) as { status: string; total_price: number | null }[]
    const availableCount = plots.filter((pl) => pl.status === 'available').length
    const prices = plots.map((pl) => pl.total_price).filter((v): v is number => v !== null)
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      latitude: p.latitude,
      longitude: p.longitude,
      thumbnail_url: p.thumbnail_url,
      available_count: availableCount,
      starting_price: prices.length > 0 ? Math.min(...prices) : null,
    }
  })

  return (
    <div style={{ height: '100vh', overflow: 'hidden' }}>
      <MaplibreMap projects={mapProjects} />
    </div>
  )
}
