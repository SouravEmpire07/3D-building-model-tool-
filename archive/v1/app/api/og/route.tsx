import { ImageResponse } from 'next/og'
import type { NextRequest } from 'next/server'
import { createStaticClient } from '@/lib/supabase/server'
import { getCompanyBySlug } from '@/lib/company'
import { tenantSeoFor, locationLabel, formatINR, BRAND } from '@/lib/seo/site'

// Tenant OG social-share cards, served OUTSIDE the [company] route tree so the
// tenant proxy (which prefixes public paths with the company slug) leaves the
// URL alone — /api/* bypasses the middleware. Query:
//   c = company slug (required)   p = project slug (optional, → per-project card)
export const runtime = 'nodejs'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

function card(children: React.ReactNode) {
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
        {children}
      </div>
    ),
    { ...size },
  )
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const companySlug = searchParams.get('c') ?? ''
  const projectSlug = searchParams.get('p') ?? ''

  const company = companySlug ? await getCompanyBySlug(companySlug) : null
  const tenant = company ? tenantSeoFor(company) : null
  const legalName = tenant?.brand.legalName ?? BRAND.legalName
  const loc = tenant ? locationLabel(tenant.location) : ''

  // ── Per-project card ──────────────────────────────────────────────────────
  if (projectSlug && company) {
    let name = tenant?.brand.name ?? BRAND.name
    let available = 0
    let minPrice: number | null = null
    try {
      const supabase = createStaticClient()
      const { data: project } = await supabase
        .from('projects')
        .select('name, plots(status, total_price)')
        .eq('company_id', company.id)
        .eq('slug', projectSlug)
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
      legalName,
    ]
      .filter(Boolean)
      .join('   ·   ')

    return card(
      <>
        <div style={{ display: 'flex', fontSize: 28, letterSpacing: 4, textTransform: 'uppercase', opacity: 0.85 }}>
          {legalName}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 96, fontWeight: 700, lineHeight: 1.02 }}>{name}</div>
          <div style={{ display: 'flex', fontSize: 36, marginTop: 16, opacity: 0.92 }}>
            Plotted Development{loc ? ` · ${loc}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', fontSize: 28, opacity: 0.85 }}>{footer}</div>
      </>,
    )
  }

  // ── Company-level card ────────────────────────────────────────────────────
  const headline = tenant?.location.area ? 'Premium Plots in' : 'Premium Residential'
  const headline2 = tenant?.location.area ?? 'Plots'

  return card(
    <>
      <div style={{ display: 'flex', fontSize: 30, letterSpacing: 4, textTransform: 'uppercase', opacity: 0.85 }}>
        {legalName}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', fontSize: 84, fontWeight: 700, lineHeight: 1.04 }}>{headline}</div>
        <div style={{ display: 'flex', fontSize: 84, fontWeight: 700, lineHeight: 1.04 }}>{headline2}</div>
        <div style={{ display: 'flex', fontSize: 34, marginTop: 18, opacity: 0.9 }}>
          {loc ? `${loc} · ` : ''}Gated plotted developments
        </div>
      </div>
      <div style={{ display: 'flex', fontSize: 26, opacity: 0.8 }}>
        Live availability map · Book a free site visit
      </div>
    </>,
  )
}
