/**
 * Schema.org JSON-LD builders. Each function returns a plain node (no @context);
 * compose them with `jsonLdGraph(...)` and render via <JsonLd>. Only real,
 * known-true values are emitted — optional contact/social fields appear solely
 * when their env vars are set (no fabricated NAP data).
 */
import {
  SITE_URL,
  BRAND,
  LOCATION,
  absoluteUrl,
  cleanText,
  socialLinks,
  contactPhone,
} from './site'

type Node = Record<string, unknown>

const ORG_ID = `${SITE_URL}/#organization`
const WEBSITE_ID = `${SITE_URL}/#website`

function postalAddress(): Node {
  return {
    '@type': 'PostalAddress',
    addressLocality: LOCATION.locality,
    addressRegion: LOCATION.region,
    postalCode: LOCATION.postalCode,
    addressCountry: LOCATION.countryCode,
  }
}

/** Wrap nodes into a single @graph document. Falsy nodes are dropped. */
export function jsonLdGraph(...nodes: Array<Node | null | undefined | false>): Node {
  return { '@context': 'https://schema.org', '@graph': nodes.filter(Boolean) as Node[] }
}

export function organizationJsonLd(opts: { logo?: string | null } = {}): Node {
  const sameAs = socialLinks()
  const phone = contactPhone()
  return {
    '@type': 'RealEstateAgent',
    '@id': ORG_ID,
    name: BRAND.legalName,
    alternateName: BRAND.name,
    url: SITE_URL,
    description: `${BRAND.name} by ${BRAND.developer} — ${BRAND.tagline}.`,
    ...(opts.logo ? { logo: absoluteUrl(opts.logo), image: absoluteUrl(opts.logo) } : {}),
    address: postalAddress(),
    areaServed: [
      { '@type': 'Place', name: 'North Bengaluru' },
      { '@type': 'Place', name: 'Chikkaballapur' },
      { '@type': 'City', name: 'Bengaluru' },
    ],
    ...(sameAs.length ? { sameAs } : {}),
    ...(phone ? { telephone: phone } : {}),
  }
}

export function websiteJsonLd(): Node {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: SITE_URL,
    name: BRAND.legalName,
    inLanguage: 'en-IN',
    publisher: { '@id': ORG_ID },
  }
}

export function breadcrumbJsonLd(items: Array<{ name: string; url: string }>): Node {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.url),
    })),
  }
}

export function itemListJsonLd(opts: {
  name: string
  items: Array<{ name: string; url: string }>
}): Node {
  return {
    '@type': 'ItemList',
    name: opts.name,
    numberOfItems: opts.items.length,
    itemListElement: opts.items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      url: absoluteUrl(item.url),
    })),
  }
}

export function placeJsonLd(opts: {
  name: string
  lat?: number | null
  lng?: number | null
}): Node {
  return {
    '@type': 'Place',
    name: opts.name,
    address: postalAddress(),
    ...(opts.lat != null && opts.lng != null
      ? { geo: { '@type': 'GeoCoordinates', latitude: opts.lat, longitude: opts.lng } }
      : {}),
  }
}

/** A plotted development, modeled as a Product with an AggregateOffer. */
export function projectJsonLd(opts: {
  name: string
  slug: string
  description?: string | null
  image?: string | null
  available?: number | null
  total?: number | null
  minPrice?: number | null
  maxPrice?: number | null
}): Node {
  const url = absoluteUrl(`/project/${opts.slug}`)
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
        seller: { '@id': ORG_ID },
      }
    : undefined

  return {
    '@type': 'Product',
    '@id': `${url}#development`,
    name: `${opts.name} — Plotted Development, ${LOCATION.area}`,
    category: 'Residential Plots',
    brand: { '@type': 'Brand', name: BRAND.legalName },
    url,
    ...(opts.image ? { image: absoluteUrl(opts.image) } : {}),
    description:
      cleanText(opts.description) ||
      `${opts.name} by ${BRAND.legalName} — a gated, plotted residential development in ${LOCATION.locality}, ${LOCATION.area} (${LOCATION.region}).`,
    areaServed: `${LOCATION.area}, ${LOCATION.region}`,
    additionalProperty: [
      { '@type': 'PropertyValue', name: 'Locality', value: `${LOCATION.locality}, ${LOCATION.area}` },
      ...(opts.available != null
        ? [{ '@type': 'PropertyValue', name: 'Available plots', value: String(opts.available) }]
        : []),
    ],
    ...(offers ? { offers } : {}),
  }
}

/** A single residential plot, modeled as a Product with one Offer. */
export function plotJsonLd(opts: {
  projectName: string
  projectSlug: string
  identifier: string
  status: string
  areaSqft?: number | null
  facing?: string | null
  dimension?: string | null
  totalPrice?: number | null
  image?: string | null
}): Node {
  const url = absoluteUrl(`/project/${opts.projectSlug}/plot/${opts.identifier}`)
  const availability =
    opts.status === 'available'
      ? 'https://schema.org/InStock'
      : opts.status === 'booked'
        ? 'https://schema.org/SoldOut'
        : 'https://schema.org/OutOfStock'
  const area = opts.areaSqft != null ? Math.round(opts.areaSqft) : null

  const additionalProperty = [
    area != null && { '@type': 'PropertyValue', name: 'Plot area', value: `${area} sq ft` },
    opts.facing && { '@type': 'PropertyValue', name: 'Facing', value: opts.facing },
    opts.dimension && { '@type': 'PropertyValue', name: 'Dimensions', value: opts.dimension },
    { '@type': 'PropertyValue', name: 'Locality', value: `${LOCATION.locality}, ${LOCATION.area}` },
  ].filter(Boolean)

  return {
    '@type': 'Product',
    '@id': `${url}#plot`,
    name: `Plot ${opts.identifier} — ${opts.projectName}, ${LOCATION.area}`,
    category: 'Residential Plot',
    brand: { '@type': 'Brand', name: BRAND.legalName },
    url,
    ...(opts.image ? { image: absoluteUrl(opts.image) } : {}),
    description: `${area != null ? `${area} sq ft ` : ''}${
      opts.facing ? `${opts.facing}-facing ` : ''
    }residential plot in ${opts.projectName}, ${LOCATION.locality}, ${LOCATION.area} (${LOCATION.region}). Plotted development by ${BRAND.legalName}.`,
    additionalProperty,
    ...(opts.totalPrice != null
      ? {
          offers: {
            '@type': 'Offer',
            priceCurrency: 'INR',
            price: Math.round(opts.totalPrice),
            availability,
            url,
            seller: { '@id': ORG_ID },
          },
        }
      : {}),
  }
}
