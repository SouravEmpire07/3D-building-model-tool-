import { ImageResponse } from 'next/og'
import { BRAND, LOCATION } from '@/lib/seo/site'

// Default branded social-share card. Applies to every route except the project
// subtree, which provides its own per-project card.
export const alt = `${BRAND.legalName} — Premium Plots in ${LOCATION.area}`
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function OpengraphImage() {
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
        <div style={{ display: 'flex', fontSize: 30, letterSpacing: 4, textTransform: 'uppercase', opacity: 0.85 }}>
          {BRAND.legalName}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 84, fontWeight: 700, lineHeight: 1.04 }}>Premium Plots in</div>
          <div style={{ display: 'flex', fontSize: 84, fontWeight: 700, lineHeight: 1.04 }}>{LOCATION.area}</div>
          <div style={{ display: 'flex', fontSize: 34, marginTop: 18, opacity: 0.9 }}>
            {LOCATION.locality} · Gated plotted developments
          </div>
        </div>
        <div style={{ display: 'flex', fontSize: 26, opacity: 0.8 }}>
          Live availability map · Book a free site visit
        </div>
      </div>
    ),
    { ...size },
  )
}
