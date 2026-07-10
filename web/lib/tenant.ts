/**
 * Multi-tenant host/slug rules. Pure string logic ONLY — this module is
 * imported by proxy.ts (edge) as well as pages and API routes, so it must not
 * pull in Supabase or any Node-only dependency.
 *
 * URL model:
 *   {companySlug}.{TENANT_ROOT_DOMAIN}/...   → public site of that company
 *   {companySlug}.localhost:3000/...          → same, in local dev
 *   booksft.xploresft.com, localhost, *.vercel.app → DEFAULT_COMPANY_SLUG
 *
 * The company NEVER appears in the visible path — proxy.ts rewrites every
 * public request to the internal /[company]/... route tree based on the host.
 * All internal links therefore stay host-relative (e.g. "/manchanbale/plan").
 */

/** Apex domain whose subdomains are tenant sites. */
export const TENANT_ROOT_DOMAIN =
  process.env.NEXT_PUBLIC_TENANT_ROOT_DOMAIN ?? 'xploresft.com'

/** Company served on hosts that aren't a tenant subdomain (current prod host, previews, localhost). */
export const DEFAULT_COMPANY_SLUG =
  process.env.NEXT_PUBLIC_DEFAULT_COMPANY_SLUG ?? 'nava'

/**
 * Subdomains that can never be companies. Mirrors the DB CHECK constraint
 * (companies_slug_reserved) — keep the two lists in sync.
 */
export const RESERVED_COMPANY_SLUGS = [
  'admin', 'www', 'api', 'app', 'mail', 'ftp', 'smtp',
  'static', 'assets', 'cdn', 'booksft', 'xploresft', 'vercel',
] as const

/**
 * Path segments that live at the tenant root and therefore can never be a
 * PROJECT slug (projects are served at /{projectSlug} with no prefix).
 */
export const RESERVED_PROJECT_SLUGS = [
  'admin', 'api', 'book', 'map', 'project',
  'opengraph-image', 'twitter-image', 'icon', 'apple-icon',
  'sitemap.xml', 'robots.txt', 'manifest.webmanifest',
] as const

/** Valid DNS label: lowercase alphanumeric + inner hyphens, max 63 chars. */
export const COMPANY_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

export function isValidCompanySlug(slug: string): boolean {
  return (
    COMPANY_SLUG_PATTERN.test(slug) &&
    !(RESERVED_COMPANY_SLUGS as readonly string[]).includes(slug)
  )
}

export function isValidProjectSlug(slug: string): boolean {
  return (
    /^[a-z0-9][a-z0-9-]*$/.test(slug) &&
    !(RESERVED_PROJECT_SLUGS as readonly string[]).includes(slug)
  )
}

/**
 * Resolve which company a request host belongs to. Always returns a slug —
 * unknown/apex/preview hosts fall back to the default company; whether the
 * slug actually exists is decided by the [company] layout (→ 404).
 */
export function companySlugFromHost(hostHeader: string | null | undefined): string {
  const host = (hostHeader ?? '').split(':')[0].toLowerCase()

  // {slug}.localhost — modern browsers resolve *.localhost to loopback,
  // letting a second tenant be tested in dev without DNS.
  if (host.endsWith('.localhost')) {
    const label = host.slice(0, -'.localhost'.length)
    if (isValidCompanySlug(label)) return label
  }

  if (host.endsWith(`.${TENANT_ROOT_DOMAIN}`)) {
    const label = host.slice(0, -(TENANT_ROOT_DOMAIN.length + 1))
    // Multi-level labels (admin.booksft, …) and reserved names are not tenants.
    if (!label.includes('.') && isValidCompanySlug(label)) return label
  }

  return DEFAULT_COMPANY_SLUG
}

/**
 * Canonical public origin for a company. The default company keeps the
 * historical production host (its URLs are already indexed); every other
 * company lives on its subdomain.
 */
export function companyOrigin(slug: string, defaultOrigin: string): string {
  if (slug === DEFAULT_COMPANY_SLUG) return defaultOrigin
  return `https://${slug}.${TENANT_ROOT_DOMAIN}`
}
