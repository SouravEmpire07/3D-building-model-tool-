import { TENANT_ROOT_DOMAIN } from '@/lib/tenant';

/** Canonical origin of the BookSFT product marketing site. */
export const MARKETING_ORIGIN =
  process.env.NODE_ENV === 'production'
    ? `https://booksft.${TENANT_ROOT_DOMAIN}`
    : 'http://booksft.localhost:3000';

/** Canonical public origin for a tenant. */
export function companyOrigin(slug: string): string {
  return process.env.NODE_ENV === 'production'
    ? `https://${slug}.${TENANT_ROOT_DOMAIN}`
    : `http://${slug}.localhost:3000`;
}
