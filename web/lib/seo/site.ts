/**
 * SEO / site-level constants and per-tenant derivation.
 *
 * Canonical origin of the DEFAULT tenant. Resolution order:
 *   1. NEXT_PUBLIC_SITE_URL          ← optional override (set in Vercel only to change host)
 *   2. https://booksft.xploresft.com ← production default (NODE_ENV=production)
 *   3. http://localhost:3000         ← dev default
 *
 * Multi-tenant: every public page belongs to a company. Use `tenantSeoFor(company)`
 * to get that company's canonical origin, brand, location and keywords — the
 * NAVA-specific values below are only the fallbacks for the default tenant and
 * host-less contexts (manifest).
 */
import type { Company } from '@/lib/company'
import { companyOrigin } from '@/lib/tenant'

const PRODUCTION_URL = 'https://booksft.xploresft.com'

function resolveSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.NODE_ENV === 'production' ? PRODUCTION_URL : 'http://localhost:3000')
  const withProtocol = /^https?:\/\//.test(raw) ? raw : `https://${raw}`
  return withProtocol.replace(/\/+$/, '')
}

export const SITE_URL = resolveSiteUrl()

/** Build an absolute URL on the DEFAULT origin; pass already-absolute URLs through. */
export function absoluteUrl(pathOrUrl: string = '/'): string {
  if (/^https?:\/\//.test(pathOrUrl)) return pathOrUrl
  return `${SITE_URL}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`
}

// --- Default-tenant brand (NAVA) — fallbacks only; live values come from the
// --- companies table via tenantSeoFor(). ---------------------------------
export const BRAND = {
  name: 'NAVA',
  legalName: 'NAVA by Xsquared',
  developer: 'Xsquared',
  tagline: 'Premium plotted developments in North Bengaluru',
} as const

export const LOCATION = {
  locality: 'Chikkaballapur',
  area: 'North Bengaluru',
  region: 'Karnataka',
  regionCode: 'KA',
  postalCode: '562101',
  country: 'India',
  countryCode: 'IN',
} as const

export const KEYWORDS = [
  'NAVA Manchanbale',
  'NAVA Manchanballe',
  'Nava Manchanballe plots',
  'Nava Manchanballe North Bangalore',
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

// --- Per-tenant SEO context ------------------------------------------------

export interface TenantBrand {
  name: string
  legalName: string
  tagline: string
}

export interface TenantLocation {
  locality: string
  area: string
  region: string
  regionCode: string
  postalCode: string
  country: string
  countryCode: string
}

export interface TenantSeo {
  /** Company slug (= subdomain label). */
  slug: string
  /** Canonical https origin of this tenant's public site. */
  origin: string
  brand: TenantBrand
  location: TenantLocation
  keywords: readonly string[]
  /** Absolute URL on this tenant's origin; absolute inputs pass through. */
  url: (pathOrUrl?: string) => string
  /** Absolute og:image URL (served by /api/og, which bypasses the tenant proxy). */
  ogImage: (projectSlug?: string) => string
}

/** "Chikkaballapur, North Bengaluru" — skips whichever parts are unset. */
export function locationLabel(location: TenantLocation): string {
  return [location.locality, location.area].filter(Boolean).join(', ')
}

export function tenantSeoFor(company: Company): TenantSeo {
  const origin = companyOrigin(company.slug, SITE_URL)
  const name = company.name
  const brand: TenantBrand = {
    name,
    legalName: company.legal_name || name,
    tagline: company.tagline || `Premium plotted developments by ${name}`,
  }
  const location: TenantLocation = {
    locality: company.locality ?? '',
    area: company.area || company.region || 'India',
    region: company.region || 'India',
    regionCode: company.region_code ?? '',
    postalCode: company.postal_code ?? '',
    country: 'India',
    countryCode: 'IN',
  }
  const keywords: readonly string[] = company.keywords?.length
    ? company.keywords
    : [name, brand.legalName, `${name} plots`, `plots by ${name}`, `${name} plotted development`]

  const url = (pathOrUrl = '/') => {
    if (/^https?:\/\//.test(pathOrUrl)) return pathOrUrl
    return `${origin}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`
  }

  return {
    slug: company.slug,
    origin,
    brand,
    location,
    keywords,
    url,
    ogImage: (projectSlug?: string) =>
      url(`/api/og?c=${encodeURIComponent(company.slug)}${projectSlug ? `&p=${encodeURIComponent(projectSlug)}` : ''}`),
  }
}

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
