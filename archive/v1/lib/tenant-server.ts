import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { companySlugFromHost } from '@/lib/tenant'
import { V1_SCHEMA } from '@/lib/supabase/schema'

/**
 * Resolve the tenant a public API request belongs to from its Host header
 * (the lead/booking forms POST same-origin from the tenant site). Service-role
 * client — server routes only. Best-effort: returns null on any failure so
 * callers never block a lead on attribution.
 */
export async function companyIdFromRequestHost(request: Request): Promise<string | null> {
  const slug = companySlugFromHost(request.headers.get('host'))
  try {
    const supabase = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { db: { schema: V1_SCHEMA }, auth: { autoRefreshToken: false, persistSession: false } },
    )
    const { data } = await supabase
      .from('companies')
      .select('id')
      .eq('slug', slug)
      .maybeSingle()
    return data?.id ?? null
  } catch {
    return null
  }
}
