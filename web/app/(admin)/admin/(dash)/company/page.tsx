import Link from 'next/link';
import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import { inr } from '@/lib/format';
import type { CompanySubscription, ProjectKind } from '@/types/db';
import CompanyForm from '@/components/admin/CompanyForm';

export const dynamic = 'force-dynamic';

const KIND_LABEL: Record<ProjectKind, string> = {
  plotted: 'Plotted', apartment: 'Apartments', villa: 'Villas', mixed: 'Mixed',
  managed_office: 'Managed office',
};

const PERIOD_LABEL: Record<string, string> = {
  monthly: 'per month', annual: 'per year', one_time: 'one-time',
};

function money(amount: number | null, currency: string): string {
  if (amount == null) return '—';
  return currency === 'INR' ? inr(amount) : `${currency} ${amount.toLocaleString('en-IN')}`;
}

export default async function CompanyPage() {
  const { company, member, isStaff } = await requireMember();
  const db = await createServerClient();

  if (!company) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-7 sm:py-8">
        <h1 className="text-[24px] font-bold tracking-tight">Company</h1>
        <div className="panel mt-6 p-6">
          <p className="text-[15px] font-semibold">You&rsquo;re platform staff</p>
          <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">
            You aren&rsquo;t scoped to one company, so there are no settings to show here.
          </p>
          <Link href="/admin/platform" className="btn mt-4">See every company</Link>
        </div>
      </div>
    );
  }

  // Usage is counted here rather than trusted from anywhere: the numbers on this
  // page are what a client will argue with us about, so they come from the rows.
  const [{ data: sub }, { data: projectRows }, { count: memberCount }] = await Promise.all([
    db.from('company_subscriptions').select('*').eq('company_id', company.id).maybeSingle(),
    // Published only: the cap is on published projects (`lib/limits.ts`), and drafts are free.
    db.from('projects').select('kind').eq('company_id', company.id).eq('is_published', true),
    db.from('members').select('*', { count: 'exact', head: true })
      .eq('company_id', company.id).eq('is_active', true),
  ]);

  const s = sub as CompanySubscription | null;
  const projects = (projectRows as { kind: ProjectKind }[] | null) ?? [];
  const usedByKind = projects.reduce<Partial<Record<ProjectKind, number>>>((acc, p) => {
    acc[p.kind] = (acc[p.kind] ?? 0) + 1;
    return acc;
  }, {});

  const expires = s?.expires_at ? new Date(s.expires_at) : null;
  const perType = s?.project_limit_mode === 'per_type';
  const hasCommercial = Boolean(s?.contract_amount ?? s?.per_project_amount);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-7 sm:py-8">
      <header>
        <h1 className="text-[24px] font-bold tracking-tight">Company</h1>
        <p className="mono mt-0.5 break-all text-[13px] text-[color:var(--color-muted)]">
          {company.slug}.xploresft.com
        </p>
      </header>

      <section className="panel mt-6 p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold tracking-tight">Your account</h2>

        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13.5px]">
          <dt className="text-[color:var(--color-muted)]">Status</dt>
          <dd className="m-0 font-medium capitalize">{s?.status ?? 'active'}</dd>

          <dt className="text-[color:var(--color-muted)]">Projects</dt>
          <dd className="m-0 font-medium">
            {perType ? (
              <span className="flex flex-col gap-0.5">
                {(Object.keys(KIND_LABEL) as ProjectKind[]).map((k) => {
                  const cap = s?.max_projects_by_kind?.[k];
                  // A kind with no cap set is not sold — say so rather than
                  // showing "0 of 0", which reads like a mistake.
                  if (cap == null) return null;
                  return (
                    <span key={k}>
                      {KIND_LABEL[k]}: <b>{usedByKind[k] ?? 0}</b> of {cap} published
                    </span>
                  );
                })}
              </span>
            ) : (
              <>
                <b>{projects.length}</b> of {s?.max_projects ?? 'unlimited'} published
              </>
            )}
          </dd>

          <dt className="text-[color:var(--color-muted)]">Team members</dt>
          <dd className="m-0 font-medium">
            <b>{memberCount ?? 0}</b> of {s?.max_members ?? 'unlimited'}
          </dd>

          {expires && (
            <>
              <dt className="text-[color:var(--color-muted)]">Renews / expires</dt>
              <dd className="m-0 font-medium">
                {expires.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
              </dd>
            </>
          )}
        </dl>

        {hasCommercial && (
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-t border-[color:var(--color-line-soft)] pt-3 text-[13.5px]">
            {s?.contract_amount != null && (
              <>
                <dt className="text-[color:var(--color-muted)]">Your plan</dt>
                <dd className="m-0 font-medium">
                  {money(s.contract_amount, s.currency)}{' '}
                  <span className="text-[color:var(--color-muted)]">
                    {PERIOD_LABEL[s.contract_period ?? ''] ?? ''}
                  </span>
                </dd>
              </>
            )}
            {s?.per_project_amount != null && (
              <>
                <dt className="text-[color:var(--color-muted)]">Per project</dt>
                <dd className="m-0 font-medium">{money(s.per_project_amount, s.currency)}</dd>
              </>
            )}
            {s?.billing_email && (
              <>
                <dt className="text-[color:var(--color-muted)]">Billing email</dt>
                <dd className="m-0 break-all font-medium">{s.billing_email}</dd>
              </>
            )}
            {s?.gstin && (
              <>
                <dt className="text-[color:var(--color-muted)]">GSTIN</dt>
                <dd className="mono m-0 font-medium">{s.gstin}</dd>
              </>
            )}
          </dl>
        )}

        <p className="mt-3 text-[12.5px] text-[color:var(--color-muted)]">
          Limits and billing are set by us. To add projects or seats, email{' '}
          <a className="text-[color:var(--color-accent)]" href="mailto:business@xploresft.com">
            business@xploresft.com
          </a>
          .
        </p>
      </section>

      <section className="mt-6">
        <h2 className="mb-3 text-[17px] font-semibold tracking-tight">Details</h2>
        <CompanyForm company={company} canEdit={isStaff || member.is_owner} />
      </section>
    </div>
  );
}
