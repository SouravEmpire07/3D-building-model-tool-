import { headers } from 'next/headers'
import { adminScopeFromHost } from '@/lib/tenant'
import { getCompanyBySlug, type Company } from '@/lib/company'

/**
 * Which admin surface this request is on, resolved from the Host header.
 *   platform → admin.booksft.* — the owners' dashboard (companies, BookSFT leads)
 *   tenant   → {slug}.admin.*  — one company's admin; every list/query on the
 *              page must be filtered to `company.id` so a super-admin browsing
 *              a tenant's admin sees only that tenant (RLS already scopes
 *              company admins; the explicit filter is for supers, whose RLS
 *              sees everything).
 * company is null on the platform host, and also when a tenant host names a
 * slug that doesn't exist (callers should 404 then).
 */
export interface ResolvedAdminScope {
  type: 'platform' | 'tenant'
  company: Company | null
}

export async function getAdminScope(): Promise<ResolvedAdminScope> {
  const host = (await headers()).get('host')
  const scope = adminScopeFromHost(host)
  if (!scope || scope.type === 'platform') return { type: 'platform', company: null }
  return { type: 'tenant', company: await getCompanyBySlug(scope.slug) }
}
