import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import type { Enquiry, Project } from '@/types/db';

export const dynamic = 'force-dynamic';

const KIND_LABEL: Record<string, string> = {
  callback: 'Callback', site_visit: 'Site visit', unit_enquiry: 'Unit enquiry',
};

export default async function EnquiriesPage() {
  await requireMember();
  const db = await createServerClient();

  // RLS decides what is visible: everyone on a project sees its enquiries.
  const [{ data: rows }, { data: projectRows }] = await Promise.all([
    db.from('enquiries').select('*').order('created_at', { ascending: false }).limit(300),
    db.from('projects').select('id,name,slug'),
  ]);

  const enquiries = (rows as Enquiry[] | null) ?? [];
  const projects = new Map(((projectRows as Project[] | null) ?? []).map((p) => [p.id, p.name]));

  return (
    <div className="mx-auto max-w-4xl px-7 py-8">
      <header>
        <h1 className="text-[24px] font-bold tracking-tight">Enquiries</h1>
        <p className="mt-0.5 text-[13.5px] text-[color:var(--color-muted)]">
          Everyone with access to a project sees its enquiries.
        </p>
      </header>

      {enquiries.length === 0 ? (
        <div className="panel mt-7 p-8 text-center">
          <p className="text-[15px] font-semibold">Nothing yet</p>
          <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">
            Enquiries from your public site land here.
          </p>
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-2">
          {enquiries.map((e) => (
            <li key={e.id} className="panel flex flex-wrap items-center gap-x-4 gap-y-1 p-3.5">
              <span className="text-[14.5px] font-semibold">{e.name}</span>
              <a href={`tel:${e.phone}`} className="mono text-[13px] text-[color:var(--color-accent)]">
                {e.phone}
              </a>
              <span className="mono rounded bg-[color:var(--color-paper-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-muted)]">
                {KIND_LABEL[e.kind] ?? e.kind}
              </span>
              {e.project_id && (
                <span className="text-[12.5px] text-[color:var(--color-muted)]">
                  {projects.get(e.project_id) ?? '—'}
                </span>
              )}
              <span className="mono ml-auto text-[11.5px] text-[color:var(--color-faint)]">
                {new Date(e.created_at).toLocaleDateString('en-IN', {
                  day: 'numeric', month: 'short', year: 'numeric',
                })}
              </span>
              {e.note && (
                <p className="basis-full text-[12.5px] text-[color:var(--color-muted)]">{e.note}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
