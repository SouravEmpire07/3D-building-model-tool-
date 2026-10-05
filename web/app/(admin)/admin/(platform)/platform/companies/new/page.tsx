import Link from 'next/link';
import { headers } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import { tenantHostSuffix, isUuid } from '@/lib/acting-company';
import CreateCompany from '@/components/admin/platform/CreateCompany';

export const dynamic = 'force-dynamic';

/**
 * Create a company. Reachable on its own, or from BookSFT leads via
 * "Convert to company", which links here as
 *   /admin/platform/companies/new?lead={id}&name=…&email=…
 *
 * The id is the only part that is trusted: the lead is READ HERE, server-side,
 * so the prefill reflects the row rather than whatever was in the URL. The
 * loose `name`/`email` params are accepted only as typing shortcuts for fields
 * the super admin sees and confirms before anything is created.
 */
export default async function NewCompanyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Staff-only and the password gate are both enforced by the (platform)
  // layout, which renders before this page.
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
  const leadId = isUuid(one(sp.lead)) ? one(sp.lead) : null;

  const host = (await headers()).get('host');

  let lead: {
    id: string; name: string; company_name: string | null;
    phone: string; city: string | null; status: string;
  } | null = null;
  if (leadId) {
    // Service role, deliberately. `saas_leads` has RLS on with no policy that
    // admits a browser session, so a createServerClient() read returns nothing
    // whatever the caller's rights — it would fail SILENTLY and the prefill
    // would just never appear. The caller is already proven to be platform
    // staff by the layout, which is the actual authorisation.
    const service = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { data } = await service
      .from('saas_leads')
      .select('id,name,company_name,phone,city,status')
      .eq('id', leadId)
      .maybeSingle();
    lead = data ?? null;
  }

  const prefillName = lead ? (lead.company_name?.trim() || lead.name.trim()) : one(sp.name).trim();
  // The leads tab links with owner_name/phone/city; a lead may carry no email
  // (the marketing form does not require one), so this is often blank and the
  // super admin types it. Accept `email` when something does supply it.
  const prefillEmail = one(sp.email).trim().toLowerCase();

  return (
    <div className="mx-auto w-full max-w-[780px] px-5 py-8 sm:px-8 sm:py-10">
      <Link href="/admin/platform" className="pl-btn pl-btn-quiet -ml-1.5 mb-5">
        <span aria-hidden>←</span> Companies
      </Link>

      {/* The heading is the form's, not the page's: once the company exists the
          screen is a handover, and a page titled "New company" above "X is
          live" would be two headlines disagreeing with each other. */}
      <CreateCompany
        hostSuffix={tenantHostSuffix(host)}
        leadId={lead?.id ?? null}
        initialName={prefillName}
        initialOwnerEmail={prefillEmail}
        leadSummary={lead ? {
          name: lead.name,
          companyName: lead.company_name,
          phone: lead.phone,
          city: lead.city,
          alreadyConverted: lead.status === 'converted',
        } : null}
      />
    </div>
  );
}
