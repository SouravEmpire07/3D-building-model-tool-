/**
 * Single source of truth for SEO / site-level constants.
 *
 * Canonical origin is env-driven so nothing wrong is ever hardcoded. Resolution
 * order:
 *   1. NEXT_PUBLIC_SITE_URL          ← set this to the real production domain
 *   2. VERCEL_PROJECT_PRODUCTION_URL ← auto-set on Vercel production deploys
 *   3. http://localhost:3000         ← dev fallback
 *
 * IMPORTANT: set NEXT_PUBLIC_SITE_URL (e.g. https://nava.example.com) in .env
 * and in Vercel → Project → Settings → Environment Variables. Without it,
 * canonical tags / sitemap entries / OG image URLs fall back to the *.vercel.app
 * domain, which fragments your ranking signal across two hostnames.
 */
function resolveSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '') ||
    'http://localhost:3000'
  const withProtocol = /^https?:\/\//.test(raw) ? raw : `https://${raw}`
  return withProtocol.replace(/\/+$/, '')
}

export const SITE_URL = resolveSiteUrl()

/** Build an absolute URL from a path; pass already-absolute URLs through. */
export function absoluteUrl(pathOrUrl: string = '/'): string {
  if (/^https?:\/\//.test(pathOrUrl)) return pathOrUrl
  return `${SITE_URL}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`
}

// --- Brand -----------------------------------------------------------------
export const BRAND = {
  name: 'NAVA',
  legalName: 'NAVA by Xsquared',
  developer: 'Xsquared',
  tagline: 'Premium plotted developments in North Bengaluru',
} as const

// --- Location --------------------------------------------------------------
// The published inventory (Manchanbale) sits in the Chikkaballapur belt of
// North Bengaluru — confirmed by reverse-geocoding the project coordinates
// (13.4528, 77.7603 → Adavigollavarahalli village, Chikkaballapura taluk).
export const LOCATION = {
  locality: 'Chikkaballapur',
  area: 'North Bengaluru',
  region: 'Karnataka',
  regionCode: 'KA',
  postalCode: '562101',
  country: 'India',
  countryCode: 'IN',
} as const

/**
 * Target phrases woven into copy + metadata. Ordered roughly by winnability:
 * brand + hyper-local first (near-zero competition), broader head terms last.
 */
export const KEYWORDS = [
  'NAVA Manchanbale',
  'Manchanbale plots',
  'Manchanbale North Bengaluru',
  'Manchanbele plots',
  'NAVA by Xsquared',
  'Xsquared plots',
  'plots in Chikkaballapur',
  'sites for sale Chikkaballapur',
  'plots in North Bengaluru',
  'plotted development North Bangalore',
  'gated plots North Bangalore',
  'residential plots near Bengaluru airport corridor',
  'investment plots Bengaluru',
] as const

/**
 * Inline screen-reader-only style. Keeps SEO/a11y content in the DOM (crawlable)
 * without affecting the immersive full-screen visuals. Self-contained so it does
 * not depend on a Tailwind utility being emitted.
 */
export const srOnly = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const

/** Indian-format currency for snippets/copy: ₹37.77 Lakh, ₹1.27 Cr. */
export function formatINR(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return ''
  if (value >= 1e7) return `₹${(value / 1e7).toFixed(2).replace(/\.00$/, '')} Cr`
  if (value >= 1e5) return `₹${(value / 1e5).toFixed(2).replace(/\.00$/, '')} Lakh`
  return `₹${Math.round(value).toLocaleString('en-IN')}`
}

/** Collapse whitespace and clamp text for meta descriptions / JSON-LD. */
export function cleanText(input: string | null | undefined, max = 300): string {
  if (!input) return ''
  const text = input.replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  return `${text.slice(0, max - 1).trimEnd()}…`
}

/** Optional social profile URLs for Organization.sameAs (comma-separated env). */
export function socialLinks(): string[] {
  return (process.env.NEXT_PUBLIC_SOCIAL_LINKS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Optional public contact number for LocalBusiness/Organization schema. */
export function contactPhone(): string | undefined {
  const phone = process.env.NEXT_PUBLIC_CONTACT_PHONE?.trim()
  return phone || undefined
}
