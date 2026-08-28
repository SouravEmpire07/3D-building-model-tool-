import { cache } from 'react'
import { createStaticClient } from '@/lib/supabase/server'
import type { Tables } from '@/types/database'

export type Company = Tables<'companies'>

export interface CompanyLogos {
  /** Primary logo for light backgrounds (headers). Null → render nothing. */
  logoDark: string | null
  /** White / mono logo for dark backgrounds + the map pin. Null → render nothing. */
  logoWhite: string | null
  /** Sublogo lockup (e.g. XSquared). Null → render nothing. */
  xsquared: string | null
}

/**
 * Tenant lookup by slug (the subdomain label). Uses the cookie-free static
 * client so callers stay cacheable (ISR), and React cache() so the layout and
 * page of one request share a single query.
 */
export const getCompanyBySlug = cache(async (slug: string): Promise<Company | null> => {
  try {
    const supabase = createStaticClient()
    const { data } = await supabase
      .from('companies')
      .select('*')
      .eq('slug', slug)
      .maybeSingle()
    return data ?? null
  } catch {
    return null
  }
})

/**
 * Whether a company's public site is live (subscription not suspended/canceled).
 * Reads through the SECURITY DEFINER `company_is_active` fn so anon can check
 * without the billing table being readable. FAIL-OPEN: a transient error must
 * never take a paying tenant's live site down — only an explicit suspension does.
 */
export const isCompanyActive = cache(async (companyId: string): Promise<boolean> => {
  try {
    const supabase = createStaticClient()
    const { data } = await supabase.rpc('company_is_active', { target: companyId })
    return data ?? true
  } catch {
    return true
  }
})

/** Branding marks for a company. Unset marks are null — consumers render nothing. */
export function companyLogos(company: Company | null): CompanyLogos {
  return {
    logoDark: company?.logo_url ?? null,
    logoWhite: company?.logo_white_url ?? null,
    xsquared: company?.sublogo_url ?? null,
  }
}
