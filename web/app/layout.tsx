import type { Metadata } from 'next'
import { Barlow_Semi_Condensed, Poppins } from 'next/font/google'
import './globals.css'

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

export const metadata: Metadata = {
  title: 'BookSFT',
  description: 'Premium plotted development — discover your future address',
}

const SUPABASE_ORIGIN = process.env.NEXT_PUBLIC_SUPABASE_URL

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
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
