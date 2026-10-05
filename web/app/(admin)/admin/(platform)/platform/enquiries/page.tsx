import { createClient } from '@supabase/supabase-js';
import LeadTable, { type CompanyLite, type SaasLeadRow } from '@/components/admin/platform/LeadTable';
import type { Company, Database } from '@/types/db';

/**
 * OUR pipeline: enquiries from the BookSFT marketing site (`public.saas_leads`)
 * — people who want to buy the product. It is not `/admin/enquiries`, which is
 * a tenant's own buyers asking about a unit; the two tables are unrelated and
 * live at deliberately different addresses.
 *
 * Read with the service role. `saas_leads` has RLS on and no policy admitting
 * a browser session, so the ordinary admin client would render an empty list
 * forever. The key never leaves the server; access is decided by the
 * (platform) layout, which proves the caller is staff before this renders.
 */
export const dynamic = 'force-dynamic';

/** Enough for years of leads in one read; the list says so if it ever caps. */
const LIMIT = 1000;

export default async function PlatformEnquiriesPage() {
  const db = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  // select('*') on purpose: converted_company_id arrives with the super-admin
  // migration, and naming a column that does not exist yet would fail the
  // whole query rather than simply leaving the field undefined.
  const { data } = await db
    .from('saas_leads')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(LIMIT);

  const leads = (data as SaasLeadRow[] | null) ?? [];

  const convertedIds = [...new Set(
    leads.map((l) => l.converted_company_id).filter((id): id is string => Boolean(id)),
  )];

  const companies: Record<string, CompanyLite> = {};
  if (convertedIds.length > 0) {
    const { data: rows } = await db
      .from('companies').select('id,name,slug').in('id', convertedIds);
    ((rows as Pick<Company, 'id' | 'name' | 'slug'>[] | null) ?? []).forEach((c) => {
      companies[c.id] = c;
    });
  }

  return <LeadTable leads={leads} companies={companies} truncated={leads.length === LIMIT} />;
}
