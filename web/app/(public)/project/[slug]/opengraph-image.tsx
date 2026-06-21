import { ImageResponse } from 'next/og'
import { createStaticClient } from '@/lib/supabase/server'
import { BRAND, LOCATION, formatINR } from '@/lib/seo/site'

// Per-project social-share card. Next inherits this for the project's child
// segments too (/plan, /plot/[identifier], /documents).
export const alt = `NAVA plotted development in ${LOCATION.area}`
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function ProjectOpengraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  let name: string = BRAND.name
  let available = 0
  let minPrice: number | null = null
  try {
    const supabase = createStaticClient()
    const { data: project } = await supabase
      .from('projects')
      .select('name, plots(status, total_price)')
      .eq('slug', slug)
      .eq('is_published', true)
      .single()
    if (project) {
      name = project.name
      const plots = (project.plots ?? []) as Array<{ status: string; total_price: number | null }>
      for (const pl of plots) {
        if (pl.status === 'available') available++
        const price = pl.total_price != null ? Number(pl.total_price) : null
        if (price != null && (minPrice === null || price < minPrice)) minPrice = price
      }
    }
  } catch {
    // Fall back to a brand-only card if the data can't be fetched.
  }

  // ImageResponse's default font lacks the ₹ glyph — use "Rs" to avoid tofu.
  const footer = [
    minPrice != null ? `From ${formatINR(minPrice).replace('₹', 'Rs ')}` : null,
    available > 0 ? `${available} plots available` : null,
    BRAND.legalName,
  ]
    .filter(Boolean)
    .join('   ·   ')

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#235E62',
          backgroundImage: 'linear-gradient(135deg, #235E62 0%, #16403f 100%)',
          padding: '72px 80px',
          color: '#F6F3ED',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', fontSize: 28, letterSpacing: 4, textTransform: 'uppercase', opacity: 0.85 }}>
          {BRAND.legalName}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 96, fontWeight: 700, lineHeight: 1.02 }}>{name}</div>
          <div style={{ display: 'flex', fontSize: 36, marginTop: 16, opacity: 0.92 }}>
            Plotted Development · {LOCATION.area} ({LOCATION.locality})
          </div>
        </div>
        <div style={{ display: 'flex', fontSize: 28, opacity: 0.85 }}>{footer}</div>
      </div>
    ),
    { ...size },
  )
}
