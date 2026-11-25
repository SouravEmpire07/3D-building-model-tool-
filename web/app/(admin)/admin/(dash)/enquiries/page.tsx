import Link from 'next/link';
import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import type { Enquiry, Project } from '@/types/db';
import EnquiryList from '@/components/admin/EnquiryList';

export const dynamic = 'force-dynamic';

export default async function EnquiriesPage() {
  const { company } = await requireMember();
  const db = await createServerClient();

  // RLS narrows this for a company member, but a platform super sees EVERY
  // company — so while staff are acting inside one, the scope has to be
  // applied here too or another tenant's leads show up in this list.
  const scope = company?.id ?? null;

  const enquiryQ = db
    .from('enquiries').select('*').order('created_at', { ascending: false }).limit(300);
  const projectQ = db.from('projects').select('id,name,slug');
  const [{ data: rows }, { data: projectRows }] = await Promise.all([
    scope ? enquiryQ.eq('company_id', scope) : enquiryQ,
    scope ? projectQ.eq('company_id', scope) : projectQ,
  ]);

  const enquiries = (rows as Enquiry[] | null) ?? [];
  const projectName: Record<string, string> = {};
  ((projectRows as Project[] | null) ?? []).forEach((p) => { projectName[p.id] = p.name; });

  // The unit an enquiry names (e.g. C4-0301), so staff know which space it is about (P10).
  const unitIds = [...new Set(enquiries.map((e) => e.unit_id).filter((id): id is string => !!id))];
  const unitName: Record<string, string> = {};
  if (unitIds.length > 0) {
    const { data: unitRows } = await db.from('units').select('id,identifier').in('id', unitIds);
    ((unitRows as { id: string; identifier: string }[] | null) ?? []).forEach((u) => { unitName[u.id] = u.identifier; });
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-7 sm:py-8">
      <header>
        <h1 className="text-[24px] font-bold tracking-tight">Enquiries</h1>
        {/* Accurate, because the RLS says so: read access follows the project,
            and an enquiry with no project is company-wide. */}
        <p className="mt-0.5 max-w-2xl text-[13.5px] text-[color:var(--color-muted)]">
          Anyone with access to a project sees its enquiries; ones not tied to a project are
          visible to everyone in the company. Removing one is permanent — nothing is archived.
        </p>
      </header>

      {enquiries.length === 0 ? (
        <div className="panel mt-7 p-6 text-center sm:p-8">
          <p className="text-[15px] font-semibold">Nothing yet</p>
          <p className="mx-auto mt-1.5 max-w-sm text-[13.5px] text-[color:var(--color-muted)]">
            Enquiries from your public site land here — a callback, a site visit, or a
            question about one unit. Publish a project and share its link to start.
          </p>
          <Link href="/admin/projects" className="btn mt-5">Go to projects</Link>
        </div>
      ) : (
        <EnquiryList enquiries={enquiries} projectName={projectName} unitName={unitName} />
      )}
    </div>
  );
}
