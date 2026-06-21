import type { MetadataRoute } from 'next'
import { createStaticClient } from '@/lib/supabase/server'
import { absoluteUrl } from '@/lib/seo/site'

// Regenerate the sitemap hourly so newly published projects/plots and status
// changes surface to crawlers without a redeploy. Uses the cookie-free static
// client (RLS still applies — only published rows are visible).
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: absoluteUrl('/'), lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: absoluteUrl('/map'), lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: absoluteUrl('/book'), lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
  ]

  let projectRoutes: MetadataRoute.Sitemap = []
  try {
    const supabase = createStaticClient()
    const { data: projects } = await supabase
      .from('projects')
      .select('slug, created_at, plots(plot_identifier, status)')
      .eq('is_published', true)

    projectRoutes = (projects ?? []).flatMap((p) => {
      const lastModified = p.created_at ? new Date(p.created_at) : now
      const base: MetadataRoute.Sitemap = [
        { url: absoluteUrl(`/project/${p.slug}`), lastModified, changeFrequency: 'weekly', priority: 0.9 },
        { url: absoluteUrl(`/project/${p.slug}/plan`), lastModified, changeFrequency: 'daily', priority: 0.8 },
        { url: absoluteUrl(`/project/${p.slug}/documents`), lastModified, changeFrequency: 'monthly', priority: 0.6 },
      ]
      const plots = (p.plots ?? []) as Array<{ plot_identifier: string; status: string }>
      const plotRoutes: MetadataRoute.Sitemap = plots
        // Skip internally-blocked plots; surface available + booked (each is a
        // real, unique page good for long-tail "plot <id> manchanbale" queries).
        .filter((pl) => pl.status !== 'blocked' && pl.plot_identifier)
        .map((pl) => ({
          url: absoluteUrl(`/project/${p.slug}/plot/${encodeURIComponent(pl.plot_identifier)}`),
          lastModified: now,
          changeFrequency: 'weekly' as const,
          priority: pl.status === 'available' ? 0.8 : 0.5,
        }))
      return [...base, ...plotRoutes]
    })
  } catch {
    // If Supabase is unreachable at generation time, still emit the static
    // routes rather than failing the whole sitemap.
    projectRoutes = []
  }

  return [...staticRoutes, ...projectRoutes]
}
