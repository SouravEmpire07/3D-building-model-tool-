import { cache } from 'react'
import { createStaticClient } from '@/lib/supabase/server'
import type { Tables } from '@/types/database'

export type Company = Tables<'companies'>

export interface CompanyLogos {
  /** Primary logo for light backgrounds (headers). */
  logoDark: string
  /** White / mono logo for dark backgrounds + the map pin. */
  logoWhite: string
  /** Sublogo lockup (e.g. XSquared). Null → fall back to text. */
  xsquared: string | null
}

export const FALLBACK_LOGOS: CompanyLogos = {
  logoDark: '/company-fallback.png',
  logoWhite: '/logo-white.png',
  xsquared: null,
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

/** Branding marks for a company, with the bundled fallbacks where unset. */
export function companyLogos(company: Company | null): CompanyLogos {
  return {
    logoDark: company?.logo_url ?? FALLBACK_LOGOS.logoDark,
    logoWhite: company?.logo_white_url ?? FALLBACK_LOGOS.logoWhite,
    xsquared: company?.sublogo_url ?? FALLBACK_LOGOS.xsquared,
  }
}
