import Link from 'next/link';
import { headers } from 'next/headers';
import { requireMember } from '@/lib/admin';
import { createServerClient } from '@/lib/supabase/server';
import { tenantUrls } from '@/lib/acting-company';
import CreateProject from '@/components/admin/project/CreateProject';
import '@/components/admin/project/project.css';

export const dynamic = 'force-dynamic';

/**
 * Step 0. Type, name, address, location, two general fields — then the project
 * exists and everything else happens in manage.
 *
 * NOTHING is pre-checked here and nothing can be refused. The plan cap is
 * charged at PUBLISHING, not at creation (`private.enforce_project_limit()`
 * returns early unless the row is, or is becoming, published), so a client may
 * set a project up in full and meet the limit only when they go live — which
 * is the point at which it is a commercial conversation rather than a wall.
 */
export default async function NewProjectPage() {
  const { company, isStaff, acting } = await requireMember();
  const host = (await headers()).get('host');
  const db = await createServerClient();

  // Platform staff are not scoped to a company, so they pick one — unless they
  // have entered a company, in which case the session already is that company.
  const picksCompany = isStaff && !acting;

  const companies: { id: string; name: string }[] = [];
  const hosts: Record<string, string> = {};

  if (picksCompany) {
    const { data } = await db.from('companies').select('id,name,slug').order('name');
    for (const c of data ?? []) {
      companies.push({ id: c.id, name: c.name });
      hosts[c.id] = tenantUrls(c.slug, host).tenantHost;
    }
  } else if (company) {
    hosts[company.id] = tenantUrls(company.slug, host).tenantHost;
  }

  return (
    <div className={`pj-page min-h-full`}>

      <div className="mx-auto w-full max-w-[1120px] px-5 py-8 sm:px-8 sm:py-10">
        <Link href="/admin/projects" className="pj-btn pj-btn-quiet -ml-1.5 mb-5">
          <span aria-hidden>←</span> Projects
        </Link>

        <h1 className="pj-title-lg">New project</h1>

        <div className="mt-8">
          {picksCompany && companies.length === 0 ? (
            <div className="max-w-[62ch]">
              <h2 className="pj-h2">No companies yet</h2>
              <p className="pj-lead mt-2">A project needs an owning company.</p>
              <Link href="/admin/platform/companies/new" className="pj-btn mt-4">New company</Link>
            </div>
          ) : (
            <CreateProject
              companyId={company?.id}
              companies={picksCompany ? companies : undefined}
              hosts={hosts}
              maptilerKey={process.env.NEXT_PUBLIC_MAPTILER_KEY ?? ''}
            />
          )}
        </div>
      </div>
    </div>
  );
}
