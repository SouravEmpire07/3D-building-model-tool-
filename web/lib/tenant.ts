/**
 * Multi-tenant host/slug rules. Pure string logic ONLY — this module is
 * imported by proxy.ts (edge) as well as pages and API routes, so it must not
 * pull in Supabase or any Node-only dependency.
 *
 * URL model:
 *   {companySlug}.{TENANT_ROOT_DOMAIN}/...   → public site of that company
 *   {companySlug}.localhost:3000/...          → same, in local dev
 *   booksft.{TENANT_ROOT_DOMAIN}              → the BookSFT marketing site
 *   localhost, *.vercel.app, unknown hosts    → DEFAULT_COMPANY_SLUG
 *
 * The company NEVER appears in the visible path — proxy.ts rewrites every
 * public request to the internal /[company]/... route tree based on the host.
 * All internal links therefore stay host-relative (e.g. "/manchanbale/plan").
 */

/** Apex domain whose subdomains are tenant sites. */
export const TENANT_ROOT_DOMAIN =
  process.env.NEXT_PUBLIC_TENANT_ROOT_DOMAIN ?? 'xploresft.com'

/** Company served on hosts that aren't a tenant subdomain (current prod host, previews, localhost). */
const DEFAULT_COMPANY_SLUG =
  process.env.NEXT_PUBLIC_DEFAULT_COMPANY_SLUG ?? 'nava'

/**
 * Subdomains that can never be companies. Mirrors the DB CHECK constraint
 * (companies_slug_reserved) — keep the two lists in sync.
 */
const RESERVED_COMPANY_SLUGS = [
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

/**
 * Path segments that live directly under a PROJECT — `plan`, `map` and
 * `documents` are static siblings of the `[identifier]` route
 * (`/{project}/plan`, `/{project}/map`, `/{project}/documents`). Next.js
 * always prefers a static route over a dynamic one at the same level, so a
 * unit whose composed `identifier` ever equalled one of these would become
 * permanently unreachable at `/{project}/{identifier}` — silently shadowed,
 * not a 404. `units.identifier` is trigger-composed from
 * `projects.identifier_pattern` + the free-text `units.number`, and the
 * default pattern is bare `{number}`, so this is reachable from ordinary
 * data entry, not just a theoretical case.
 *
 * Checked case-insensitively. Enforce this wherever a unit's `number` (or
 * identifier_pattern) is written — there is no app-level place left to catch
 * it once compose_identifier() has run, since the colliding request never
 * reaches [identifier]/page.tsx at all.
 */
export const RESERVED_UNIT_SLUGS = ['plan', 'map', 'documents'] as const

export function isValidUnitIdentifier(identifier: string): boolean {
  const v = identifier.trim().toLowerCase()
  return v.length > 0 && !(RESERVED_UNIT_SLUGS as readonly string[]).includes(v)
}

/** Valid DNS label: lowercase alphanumeric + inner hyphens, max 63 chars. */
const COMPANY_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/**
 * The BookSFT product marketing site lives on the `booksft` subdomain (the
 * historical production host). proxy.ts rewrites this host into the internal
 * /booksft route tree instead of a tenant. `booksft.localhost` works in dev.
 */
export function isMarketingHost(hostHeader: string | null | undefined): boolean {
  const host = (hostHeader ?? '').split(':')[0].toLowerCase()
  return host === `booksft.${TENANT_ROOT_DOMAIN}` || host === 'booksft.localhost'
}

/**
 * Admin host model:
 *   admin.booksft.{root}   → PLATFORM super-admin dashboard (the owners')
 *   {slug}.admin.{root}    → that company's admin (needs the one-time wildcard
 *                            *.admin.{root} in Vercel — single-level, so it
 *                            covers every tenant with zero per-tenant infra)
 *   admin.{slug}.{root}    → also accepted, but ONLY works for slugs given an
 *                            explicit Vercel domain (a TLS wildcard cannot
 *                            cover two levels) — use the {slug}.admin form.
 * Dev twins on .localhost all work without DNS; bare localhost + /admin acts
 * as the platform host.
 */
export type AdminScope = { type: 'platform' } | { type: 'tenant'; slug: string }

export function adminScopeFromHost(hostHeader: string | null | undefined): AdminScope | null {
  const host = (hostHeader ?? '').split(':')[0].toLowerCase()
  if (host === 'localhost' || host === '127.0.0.1') return { type: 'platform' }
  for (const root of [TENANT_ROOT_DOMAIN, 'localhost']) {
    if (host === `admin.booksft.${root}`) return { type: 'platform' }
    const dotAdmin = `.admin.${root}`
    if (host.endsWith(dotAdmin)) {
      const label = host.slice(0, -dotAdmin.length)
      if (!label.includes('.') && isValidCompanySlug(label)) return { type: 'tenant', slug: label }
    }
    if (host.startsWith('admin.') && host.endsWith(`.${root}`)) {
      const label = host.slice('admin.'.length, -(root.length + 1))
      if (label && !label.includes('.') && isValidCompanySlug(label)) return { type: 'tenant', slug: label }
    }
  }
  return null
}

/**
 * Where the platform (super) admin lives, as an ABSOLUTE url, derived from the
 * CURRENT request host the same way proxy.ts builds its redirects: any
 * localhost host keeps the dev twin on the same port (bare localhost IS the
 * platform host in dev), anything else is admin.booksft.{root}.
 *
 * Absolute because the one control that uses it — leaving a support session —
 * has to work from a tenant ADMIN host too, and that is a different origin.
 */
export function platformAdminUrl(hostHeader: string | null | undefined): string {
  const [hostname, port] = (hostHeader ?? '').toLowerCase().split(':')
  const isLocal =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost')
  return isLocal
    ? `http://localhost${port ? `:${port}` : ''}/admin/platform`
    : `https://admin.booksft.${TENANT_ROOT_DOMAIN}/admin/platform`
}

export function isValidCompanySlug(slug: string): boolean {
  return (
    COMPANY_SLUG_PATTERN.test(slug) &&
    !(RESERVED_COMPANY_SLUGS as readonly string[]).includes(slug)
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

