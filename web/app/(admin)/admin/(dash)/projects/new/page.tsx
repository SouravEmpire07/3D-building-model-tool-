import Link from 'next/link';
import { requireMember } from '@/lib/admin';
import { createServerClient } from '@/lib/supabase/server';
import ProjectForm from '@/components/admin/ProjectForm';

export const dynamic = 'force-dynamic';

export default async function NewProjectPage() {
  const { company, isStaff } = await requireMember();

  // Platform staff aren't scoped to a company, so they choose one.
  let companies: { id: string; name: string }[] = [];
  if (isStaff) {
    const db = await createServerClient();
    const { data } = await db.from('companies').select('id,name').order('name');
    companies = data ?? [];
  }

  return (
    <div className="mx-auto max-w-3xl px-7 py-8">
      <nav className="mb-5 text-[13px]">
        <Link href="/admin/projects" className="text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]">
          ← Projects
        </Link>
      </nav>
      <h1 className="mb-6 text-[24px] font-bold tracking-tight">New project</h1>
      {isStaff && companies.length === 0 ? (
        <div className="panel p-6">
          <p className="text-[15px] font-semibold">No companies yet</p>
          <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">
            A project needs an owning company. Create one first.
          </p>
        </div>
      ) : (
        <ProjectForm companyId={company?.id} companies={isStaff ? companies : undefined} />
      )}
    </div>
  );
}
