import type { MetadataRoute } from 'next'
import { BRAND, LOCATION } from '@/lib/seo/site'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.legalName,
    short_name: BRAND.name,
    description: `${BRAND.legalName} — premium plotted developments in ${LOCATION.area} (${LOCATION.locality}).`,
    start_url: '/',
    display: 'standalone',
    background_color: '#F6F3ED',
    theme_color: '#235E62',
    icons: [{ src: '/icon.png', sizes: 'any', type: 'image/png' }],
  }
}
