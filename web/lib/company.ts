import { cache } from 'react';
import { createStaticClient } from '@/lib/supabase/server';
import { getCompanyBySlug } from '@/lib/queries';
import type { Company } from '@/types/db';

/**
 * Tenant resolution and the public-site gate.
 *
 * Everything here is wrapped in React `cache()` so the [company] layout and the
 * page it wraps share one query per request instead of two — they both need the
 * company row, and the layout also needs the subscription state.
 *
 * Reads go through `createStaticClient()` (cookie-free) so callers stay
 * cacheable; touching cookies() would opt every public route into per-request
 * rendering.
 */

export const getCompany = cache(async (slug: string): Promise<Company | null> => {
  try {
    return await getCompanyBySlug(createStaticClient(), slug);
  } catch {
    return null;
  }
});

/**
 * Whether a company's public site is live (subscription not suspended/canceled).
 *
 * Goes through the SECURITY DEFINER `public.company_is_active` function so anon
 * can check without `company_subscriptions` being readable — billing stays
 * private while the gate still works.
 *
 * FAIL-OPEN, deliberately: a transient error must NEVER take a paying tenant's
 * live site down. Serving a lapsed tenant for a few minutes is recoverable;
 * darkening a paying one during a Supabase blip is not. Only an explicit
 * `false` from the database pauses a site. The SQL function is fail-open for the
 * same reason (a missing subscription row counts as active).
 */
export const isCompanyActive = cache(async (companyId: string): Promise<boolean> => {
  try {
    const db = createStaticClient();
    // `Database['public']['Functions']` is empty in types/db.ts, so RPC names
    // are cast — same pattern as the unit page's unit_effective_rate call.
    const { data } = await db.rpc('company_is_active' as never, { p_company: companyId } as never);
    return (data as boolean | null) ?? true;
  } catch {
    return true;
  }
});

export interface PublicProjectLink {
  slug: string;
  name: string;
}

/**
 * The published projects of a company, slug + name only — what the shared
 * header and footer need to navigate between them. Anon RLS already hides
 * unpublished projects and every project of a paused tenant; the explicit
 * is_published filter keeps the intent visible at the call site.
 */
export const listPublicProjects = cache(async (companyId: string): Promise<PublicProjectLink[]> => {
  try {
    const { data } = await createStaticClient()
      .from('projects')
      .select('slug,name')
      .eq('company_id', companyId)
      .eq('is_published', true)
      .order('created_at', { ascending: true });
    return (data as PublicProjectLink[] | null) ?? [];
  } catch {
    return [];
  }
});
