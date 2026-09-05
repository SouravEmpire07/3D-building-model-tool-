import type { Metadata } from 'next'
import { Rethink_Sans, IBM_Plex_Mono } from 'next/font/google'
import { MARKETING_ORIGIN } from '@/lib/seo/site'
import './marketing.css'

// The BookSFT product marketing site — served ONLY on booksft.{root domain}
// (proxy.ts rewrites that host here). Brand: mother-company XploreSFT system —
// Rethink Sans, emerald on architectural paper; IBM Plex Mono plays the
// surveyor's annotations.

const rethink = Rethink_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-rethink',
})

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-plex-mono',
})

export const metadata: Metadata = {
  metadataBase: new URL(MARKETING_ORIGIN),
  title: 'BookSFT — Your layout. Live.',
  description:
    'Sell plots from a live site plan, not a PDF. BookSFT puts your plotted development online — every plot, its price, its status — updated the moment you mark it sold.',
  alternates: { canonical: '/' },
  icons: { icon: '/booksft-icon.png' },
  openGraph: {
    type: 'website',
    siteName: 'BookSFT',
    url: MARKETING_ORIGIN,
    title: 'BookSFT — Your layout. Live.',
    description: 'Sell plots from a live site plan, not a PDF.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BookSFT — Your layout. Live.',
    description: 'Sell plots from a live site plan, not a PDF.',
  },
}

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <div className={`mk ${rethink.variable} ${plexMono.variable}`}>{children}</div>
}
