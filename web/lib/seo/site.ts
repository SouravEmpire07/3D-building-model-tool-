import { TENANT_ROOT_DOMAIN } from '@/lib/tenant';
import type { Company, ProjectKind } from '@/types/db';

/**
 * Per-tenant SEO derivation.
 *
 * The company slug never appears in a public URL — proxy.ts rewrites
 * `{slug}.xploresft.com/foo` to the internal `/{slug}/foo`. So every canonical,
 * og:url and og:image URL MUST be built from the tenant ORIGIN here, never from
 * the internal `/[company]/...` path Next sees. Building one from the path
 * publishes a URL no visitor can reach and double-prefixes under the rewrite.
 *
 * Same reason there is no file-convention `opengraph-image.tsx` anywhere in the
 * public tree: Next derives that file's URL from the internal path. OG cards are
 * served by `app/api/og/route.tsx` instead, which the proxy matcher skips.
 */

/** Canonical origin of the BookSFT product marketing site. */
/** Dev only. The dev server is not always on 3000, and a canonical that names
 *  the wrong port is a confusing thing to debug later. */
const DEV_PORT = process.env.PORT ?? '3007';

export const MARKETING_ORIGIN =
  process.env.NODE_ENV === 'production'
    ? `https://booksft.${TENANT_ROOT_DOMAIN}`
    : `http://booksft.localhost:${DEV_PORT}`;

/** Canonical public origin for a tenant. */
export function companyOrigin(slug: string): string {
  return process.env.NODE_ENV === 'production'
    ? `https://${slug}.${TENANT_ROOT_DOMAIN}`
    : `http://${slug}.localhost:${DEV_PORT}`;
}

const PROJECT_KIND_LABEL: Record<ProjectKind, string> = {
  plotted: 'Plotted development',
  apartment: 'Apartments',
  villa: 'Villas',
  mixed: 'Mixed development',
  managed_office: 'Managed office',
};

export function projectKindLabel(kind: string): string {
  return PROJECT_KIND_LABEL[kind as ProjectKind] ?? kind;
}

export interface TenantLocation {
  locality: string;
  area: string;
  region: string;
  regionCode: string;
  postalCode: string;
  country: string;
  countryCode: string;
}

export interface TenantSeo {
  /** Company slug (= the subdomain label). */
  slug: string;
  /** Canonical origin of this tenant's public site. */
  origin: string;
  name: string;
  legalName: string;
  tagline: string;
  location: TenantLocation;
  keywords: readonly string[];
  /** Absolute URL on this tenant's origin; an absolute input passes through. */
  url: (pathOrUrl?: string) => string;
  /** Absolute og:image URL (served by /api/og, which the proxy leaves alone). */
  ogImage: (projectSlug?: string) => string;
}

/** "Whitefield, East Bengaluru" — skips whichever parts are unset. */
export function locationLabel(location: TenantLocation): string {
  return [location.locality, location.area].filter(Boolean).join(', ');
}

/** The full postal-ish line for a footer: locality · area · region 560066. */
export function addressLine(location: TenantLocation): string {
  const head = [location.locality, location.area, location.region].filter(Boolean).join(' · ');
  return [head, location.postalCode].filter(Boolean).join(' ');
}

export function tenantSeoFor(company: Company): TenantSeo {
  const origin = companyOrigin(company.slug);
  const name = company.name;
  const legalName = company.legal_name || name;
  const location: TenantLocation = {
    locality: company.locality ?? '',
    area: company.area || company.region || '',
    region: company.region || '',
    regionCode: company.region_code ?? '',
    postalCode: company.postal_code ?? '',
    country: 'India',
    countryCode: 'IN',
  };
  const where = locationLabel(location);
  const keywords: readonly string[] = company.keywords?.length
    ? company.keywords
    : [name, legalName, ...(where ? [`property in ${where}`] : []), `homes by ${name}`];

  const url = (pathOrUrl = '/') => {
    if (/^https?:\/\//.test(pathOrUrl)) return pathOrUrl;
    return `${origin}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
  };

  return {
    slug: company.slug,
    origin,
    name,
    legalName,
    tagline: company.tagline || (where ? `Live property inventory in ${where}` : 'Live property inventory'),
    location,
    keywords,
    url,
    ogImage: (projectSlug?: string) =>
      url(
        `/api/og?c=${encodeURIComponent(company.slug)}` +
          (projectSlug ? `&p=${encodeURIComponent(projectSlug)}` : ''),
      ),
  };
}

/** Collapse whitespace and clamp text for meta descriptions. */
export function cleanText(input: string | null | undefined, max = 300): string {
  if (!input) return '';
  const text = input.replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}
