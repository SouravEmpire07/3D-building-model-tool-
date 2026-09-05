import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import type { Company, CompanySubscription, Project } from '@/types/db';

export const dynamic = 'force-dynamic';

export default async function PlatformPage() {
  const { isStaff } = await requireMember();
  if (!isStaff) redirect('/admin/projects');

  const db = await createServerClient();
  const [{ data: companies }, { data: subs }, { data: projects }, { count: enquiryCount }] =
    await Promise.all([
      db.from('companies').select('*').order('name'),
      db.from('company_subscriptions').select('*'),
      db.from('projects').select('id,company_id,name,is_published'),
      db.from('enquiries').select('id', { count: 'exact', head: true }),
    ]);

  const subFor = new Map(((subs as CompanySubscription[] | null) ?? []).map((s) => [s.company_id, s]));
  const projectsFor = new Map<string, Project[]>();
  ((projects as Project[] | null) ?? []).forEach((p) => {
    const l = projectsFor.get(p.company_id) ?? [];
    l.push(p);
    projectsFor.set(p.company_id, l);
  });

  const list = (companies as Company[] | null) ?? [];

  return (
    <div className="mx-auto max-w-4xl px-7 py-8">
      <header>
        <h1 className="text-[24px] font-bold tracking-tight">Platform</h1>
        <p className="mt-0.5 text-[13.5px] text-[color:var(--color-muted)]">
          {list.length} {list.length === 1 ? 'company' : 'companies'} ·{' '}
          {(projects ?? []).length} projects · {enquiryCount ?? 0} enquiries
        </p>
      </header>

      <ul className="mt-6 flex flex-col gap-2.5">
        {list.map((c) => {
          const sub = subFor.get(c.id);
          const ps = projectsFor.get(c.id) ?? [];
          const live = ps.filter((p) => p.is_published).length;
          return (
            <li key={c.id} className="panel flex flex-wrap items-center gap-x-4 gap-y-1 p-4">
              <div className="min-w-0">
                <p className="text-[15.5px] font-semibold tracking-tight">{c.name}</p>
                <p className="mono text-[12px] text-[color:var(--color-muted)]">{c.slug}.xploresft.com</p>
              </div>
              <span
                className={`mono rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  sub?.status === 'active'
                    ? 'bg-[#e6f4eb] text-[#1f7a44]'
                    : 'bg-[#fdf3e3] text-[#a8620b]'
                }`}
              >
                {sub?.status ?? 'no subscription'}
              </span>
              <span className="mono ml-auto text-[12.5px] text-[color:var(--color-muted)]">
                {live}/{ps.length} live
              </span>
              <Link
                href="/admin/projects"
                className="rounded border border-[color:var(--color-line)] px-2.5 py-1 text-[12px] font-medium hover:bg-[color:var(--color-paper-2)]"
              >
                Projects
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
