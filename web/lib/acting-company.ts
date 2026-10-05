import { cookies } from 'next/headers';
import { TENANT_ROOT_DOMAIN } from '@/lib/tenant';

/**
 * Scoped support access.
 *
 * Platform staff (members.company_id IS NULL) may "enter" one company and use
 * the admin exactly as that company's owner would. The chosen company id lives
 * in an httpOnly cookie that ONLY POST /api/admin/act-as writes, after checking
 * the caller is active staff and the company exists. requireMember() honours
 * the cookie for staff alone — a company member carrying it is ignored, so it
 * can never widen a non-staff session.
 *
 * Server-only (reads next/headers). Client components receive what they need
 * as props; the cookie itself is invisible to the browser by design.
 */

export const ACTING_COMPANY_COOKIE = 'bsft_acting_company';

/** A support session, not a preference — it lapses on its own. */
const ACTING_MAX_AGE_SECONDS = 12 * 60 * 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function actingCompanyCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: ACTING_MAX_AGE_SECONDS,
  };
}

/**
 * The acting company id carried by the request, or null. This is NOT yet an
 * authorisation — requireMember() decides whether it applies to the caller.
 */
export async function readActingCompanyId(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(ACTING_COMPANY_COOKIE)?.value;
  return isUuid(raw) ? raw : null;
}

/**
 * The host suffix companies hang off, derived from the CURRENT request host
 * the same way proxy.ts builds its redirects: any localhost host → the dev
 * twins on the same port; anything else → the real root domain.
 */
export function tenantHostSuffix(hostHeader: string | null | undefined): string {
  const [hostname, port] = (hostHeader ?? '').toLowerCase().split(':');
  const isLocal =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost');
  return isLocal ? `localhost:${port || '3007'}` : TENANT_ROOT_DOMAIN;
}

/** Where a company lives: the links staff click and the URLs handed to a new owner. */
export function tenantUrls(slug: string, hostHeader: string | null | undefined) {
  const suffix = tenantHostSuffix(hostHeader);
  const proto = suffix.startsWith('localhost') ? 'http' : 'https';
  const tenantHost = `${slug}.${suffix}`;
  const adminHost = `${slug}.admin.${suffix}`;
  return {
    tenantHost,
    tenantUrl: `${proto}://${tenantHost}`,
    adminHost,
    adminUrl: `${proto}://${adminHost}/admin`,
  };
}
