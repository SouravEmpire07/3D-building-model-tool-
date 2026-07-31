/**
 * Schema.org JSON-LD builders, parameterized by tenant. Each function returns
 * a plain node (no @context); compose them with `jsonLdGraph(...)` and render
 * via <JsonLd>. Only real, known-true values are emitted — optional
 * contact/social fields appear solely when their env vars are set.
 *
 * Project URLs are tenant-root-relative: /{projectSlug}[/plan|/plot/…].
 */
import { cleanText, socialLinks, contactPhone, locationLabel, type TenantSeo } from './site'

type Node = Record<string, unknown>

function orgId(tenant: TenantSeo): string {
  return `${tenant.origin}/#organization`
}

function postalAddress(tenant: TenantSeo): Node {
  const { location } = tenant
  return {
    '@type': 'PostalAddress',
    ...(location.locality ? { addressLocality: location.locality } : {}),
    addressRegion: location.region,
    ...(location.postalCode ? { postalCode: location.postalCode } : {}),
    addressCountry: location.countryCode,
  }
}

/** Wrap nodes into a single @graph document. Falsy nodes are dropped. */
export function jsonLdGraph(...nodes: Array<Node | null | undefined | false>): Node {
  return { '@context': 'https://schema.org', '@graph': nodes.filter(Boolean) as Node[] }
}

export function organizationJsonLd(tenant: TenantSeo, opts: { logo?: string | null } = {}): Node {
  const sameAs = socialLinks()
  const phone = contactPhone()
  const areaServed = [tenant.location.area, tenant.location.locality]
    .filter(Boolean)
    .map((name) => ({ '@type': 'Place', name }))
  return {
    '@type': 'RealEstateAgent',
    '@id': orgId(tenant),
    name: tenant.brand.legalName,
    alternateName: tenant.brand.name,
    url: tenant.origin,
    description: `${tenant.brand.legalName} — ${tenant.brand.tagline}.`,
    ...(opts.logo ? { logo: tenant.url(opts.logo), image: tenant.url(opts.logo) } : {}),
    address: postalAddress(tenant),
    ...(areaServed.length ? { areaServed } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...(phone ? { telephone: phone } : {}),
  }
}

export function websiteJsonLd(tenant: TenantSeo): Node {
  return {
    '@type': 'WebSite',
    '@id': `${tenant.origin}/#website`,
    url: tenant.origin,
    name: tenant.brand.legalName,
    inLanguage: 'en-IN',
    publisher: { '@id': orgId(tenant) },
  }
}

export function breadcrumbJsonLd(tenant: TenantSeo, items: Array<{ name: string; url: string }>): Node {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: tenant.url(item.url),
    })),
  }
}

export function itemListJsonLd(
  tenant: TenantSeo,
  opts: { name: string; items: Array<{ name: string; url: string }> },
): Node {
  return {
    '@type': 'ItemList',
    name: opts.name,
    numberOfItems: opts.items.length,
    itemListElement: opts.items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      url: tenant.url(item.url),
    })),
  }
}

export function placeJsonLd(
  tenant: TenantSeo,
  opts: { name: string; lat?: number | null; lng?: number | null },
): Node {
  return {
    '@type': 'Place',
    name: opts.name,
    address: postalAddress(tenant),
    ...(opts.lat != null && opts.lng != null
      ? { geo: { '@type': 'GeoCoordinates', latitude: opts.lat, longitude: opts.lng } }
      : {}),
  }
}

/** A plotted development, modeled as a Product with an AggregateOffer. */
export function projectJsonLd(
  tenant: TenantSeo,
  opts: {
    name: string
    slug: string
    description?: string | null
    image?: string | null
    available?: number | null
    total?: number | null
    minPrice?: number | null
    maxPrice?: number | null
  },
): Node {
  const url = tenant.url(`/${opts.slug}`)
  const loc = locationLabel(tenant.location)
  const hasOffers = opts.minPrice != null
  const offers: Node | undefined = hasOffers
    ? {
        '@type': 'AggregateOffer',
        priceCurrency: 'INR',
        lowPrice: Math.round(opts.minPrice as number),
        ...(opts.maxPrice != null ? { highPrice: Math.round(opts.maxPrice) } : {}),
        ...(opts.available != null ? { offerCount: opts.available } : {}),
        availability:
          (opts.available ?? 0) > 0
            ? 'https://schema.org/InStock'
            : 'https://schema.org/SoldOut',
        url,
        seller: { '@id': orgId(tenant) },
      }
    : undefined

  return {
    '@type': 'Product',
    '@id': `${url}#development`,
    name: `${opts.name} — Plotted Development${tenant.location.area ? `, ${tenant.location.area}` : ''}`,
    category: 'Residential Plots',
    brand: { '@type': 'Brand', name: tenant.brand.legalName },
    url,
    ...(opts.image ? { image: tenant.url(opts.image) } : {}),
    description:
      cleanText(opts.description) ||
      `${opts.name} by ${tenant.brand.legalName} — a gated, plotted residential development${loc ? ` in ${loc}` : ''} (${tenant.location.region}).`,
    areaServed: `${tenant.location.area}, ${tenant.location.region}`,
    additionalProperty: [
      ...(loc ? [{ '@type': 'PropertyValue', name: 'Locality', value: loc }] : []),
      ...(opts.available != null
        ? [{ '@type': 'PropertyValue', name: 'Available plots', value: String(opts.available) }]
        : []),
    ],
    ...(offers ? { offers } : {}),
  }
}

/** A single residential plot, modeled as a Product with one Offer. */
export function plotJsonLd(
  tenant: TenantSeo,
  opts: {
    projectName: string
    projectSlug: string
    identifier: string
    status: string
    areaSqft?: number | null
    facing?: string | null
    dimension?: string | null
    totalPrice?: number | null
    image?: string | null
  },
): Node {
  const url = tenant.url(`/${opts.projectSlug}/plot/${opts.identifier}`)
  const loc = locationLabel(tenant.location)
  const availability =
    opts.status === 'available'
      ? 'https://schema.org/InStock'
      : opts.status === 'negotiation'
        ? 'https://schema.org/LimitedAvailability'
        : opts.status === 'booked' || opts.status === 'sold'
          ? 'https://schema.org/SoldOut'
          : 'https://schema.org/OutOfStock'
  const area = opts.areaSqft != null ? Math.round(opts.areaSqft) : null

  const additionalProperty = [
    area != null && { '@type': 'PropertyValue', name: 'Plot area', value: `${area} sq ft` },
    opts.facing && { '@type': 'PropertyValue', name: 'Facing', value: opts.facing },
    opts.dimension && { '@type': 'PropertyValue', name: 'Dimensions', value: opts.dimension },
    !!loc && { '@type': 'PropertyValue', name: 'Locality', value: loc },
  ].filter(Boolean)

  return {
    '@type': 'Product',
    '@id': `${url}#plot`,
    name: `Plot ${opts.identifier} — ${opts.projectName}${tenant.location.area ? `, ${tenant.location.area}` : ''}`,
    category: 'Residential Plot',
    brand: { '@type': 'Brand', name: tenant.brand.legalName },
    url,
    ...(opts.image ? { image: tenant.url(opts.image) } : {}),
    description: `${area != null ? `${area} sq ft ` : ''}${
      opts.facing ? `${opts.facing}-facing ` : ''
    }residential plot in ${opts.projectName}${loc ? `, ${loc}` : ''} (${tenant.location.region}). Plotted development by ${tenant.brand.legalName}.`,
    additionalProperty,
    ...(opts.totalPrice != null
      ? {
          offers: {
            '@type': 'Offer',
            priceCurrency: 'INR',
            price: Math.round(opts.totalPrice),
            availability,
            url,
            seller: { '@id': orgId(tenant) },
          },
        }
      : {}),
  }
}
