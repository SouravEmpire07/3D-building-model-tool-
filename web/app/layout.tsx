import type { Metadata } from 'next'
import { Barlow_Semi_Condensed, Poppins } from 'next/font/google'
import './globals.css'
import { SITE_URL, BRAND, LOCATION, KEYWORDS } from '@/lib/seo/site'

const barlowSemiCondensed = Barlow_Semi_Condensed({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-display-loaded',
})

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['300', '500', '700'],
  variable: '--font-body-loaded',
})

const DEFAULT_TITLE = `${BRAND.legalName} — Premium Plots in ${LOCATION.area} (${LOCATION.locality})`
const DEFAULT_DESCRIPTION = `${BRAND.legalName} — premium, gated plotted developments in ${LOCATION.area}. Explore Manchanbale near the ${LOCATION.locality} / Bengaluru airport corridor: browse the live plot-availability map, see pricing, and book a free guided site visit.`

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${BRAND.legalName}`,
  },
  description: DEFAULT_DESCRIPTION,
  applicationName: BRAND.legalName,
  keywords: [...KEYWORDS],
  authors: [{ name: BRAND.developer }],
  creator: BRAND.developer,
  publisher: BRAND.legalName,
  category: 'Real Estate',
  formatDetection: { telephone: true, address: true, email: true },
  // NOTE: no canonical here on purpose — `alternates` is inherited by child
  // routes, so a root canonical would point every subpage at "/". Each route
  // sets its own canonical via buildMetadata().
  manifest: '/manifest.webmanifest',
  openGraph: {
    type: 'website',
    siteName: BRAND.legalName,
    locale: 'en_IN',
    url: SITE_URL,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  // Env-driven so no placeholder verification token ships. Set
  // NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION once the GSC property is claimed.
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
}

const SUPABASE_ORIGIN = process.env.NEXT_PUBLIC_SUPABASE_URL

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en-IN"
      className={`${barlowSemiCondensed.variable} ${poppins.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        {/* Warm the Supabase connection early — storage images and client-side
            queries all hit this origin. React hoists this into <head>. */}
        {SUPABASE_ORIGIN && <link rel="preconnect" href={SUPABASE_ORIGIN} crossOrigin="anonymous" />}
        {children}
      </body>
    </html>
  )
}
