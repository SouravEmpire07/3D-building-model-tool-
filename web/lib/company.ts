import { createStaticClient } from '@/lib/supabase/server'

export interface CompanyLogos {
  /** Primary logo for light backgrounds (headers). */
  logoDark: string
  /** White / mono logo for dark backgrounds + the map pin. */
  logoWhite: string
  /** XSquared lockup logo. Null → fall back to the "by XSquared" text. */
  xsquared: string | null
}

export const FALLBACK_LOGOS: CompanyLogos = {
  logoDark: '/company-fallback.png',
  logoWhite: '/logo-white.png',
  xsquared: null,
}

/**
 * Singleton company branding. Uses the cookie-free static client so callers
 * stay cacheable (ISR). Falls back to the bundled NAVA marks if unset.
 */
export async function getCompanyLogos(): Promise<CompanyLogos> {
  try {
    const supabase = createStaticClient()
    const { data } = await supabase
      .from('company_settings')
      .select('company_logo_url, company_logo_white_url, xsquared_logo_url')
      .eq('id', 1)
      .single()

    return {
      logoDark: data?.company_logo_url ?? FALLBACK_LOGOS.logoDark,
      logoWhite: data?.company_logo_white_url ?? FALLBACK_LOGOS.logoWhite,
      xsquared: data?.xsquared_logo_url ?? FALLBACK_LOGOS.xsquared,
    }
  } catch {
    return FALLBACK_LOGOS
  }
}
