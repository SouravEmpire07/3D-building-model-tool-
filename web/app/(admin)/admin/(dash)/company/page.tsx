import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import type { CompanySubscription, Plan } from '@/types/db';
import CompanyForm from '@/components/admin/CompanyForm';

export const dynamic = 'force-dynamic';

export default async function CompanyPage() {
  const { company, member, isStaff } = await requireMember();
  const db = await createServerClient();

  if (!company) {
    return (
      <div className="mx-auto max-w-3xl px-7 py-8">
        <h1 className="text-[24px] font-bold tracking-tight">Company</h1>
        <div className="panel mt-6 p-6">
          <p className="text-[15px] font-semibold">You&rsquo;re platform staff</p>
          <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">
            You aren&rsquo;t scoped to one company, so there are no settings to show here.
            Use Overview to see every company.
          </p>
        </div>
      </div>
    );
  }

  const [{ data: sub }, { data: plans }] = await Promise.all([
    db.from('company_subscriptions').select('*').eq('company_id', company.id).maybeSingle(),
    db.from('plans').select('*').order('display_order'),
  ]);

  const subscription = sub as CompanySubscription | null;
  const plan = ((plans as Plan[] | null) ?? []).find((p) => p.code === subscription?.plan_code);

  return (
    <div className="mx-auto max-w-3xl px-7 py-8">
      <header>
        <h1 className="text-[24px] font-bold tracking-tight">Company</h1>
        <p className="mono mt-0.5 text-[13px] text-[color:var(--color-muted)]">
          {company.slug}.xploresft.com
        </p>
      </header>

      <section className="panel mt-6 p-5">
        <h2 className="text-[15px] font-semibold tracking-tight">Plan</h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13.5px]">
          <dt className="text-[color:var(--color-muted)]">Plan</dt>
          <dd className="m-0 font-medium">{plan?.label ?? subscription?.plan_code ?? '—'}</dd>
          <dt className="text-[color:var(--color-muted)]">Status</dt>
          <dd className="m-0 font-medium">{subscription?.status ?? '—'}</dd>
          <dt className="text-[color:var(--color-muted)]">Projects allowed</dt>
          <dd className="m-0 font-medium">{plan?.max_projects ?? 'Unlimited'}</dd>
          {subscription?.billing_email && (
            <>
              <dt className="text-[color:var(--color-muted)]">Billing email</dt>
              <dd className="m-0 font-medium">{subscription.billing_email}</dd>
            </>
          )}
        </dl>
        <p className="mt-3 text-[12.5px] text-[color:var(--color-muted)]">
          Billing is handled by us directly — email{' '}
          <a className="text-[color:var(--color-accent)]" href="mailto:business@xploresft.com">
            business@xploresft.com
          </a>{' '}
          to change your plan.
        </p>
      </section>

      <section className="mt-6">
        <h2 className="mb-3 text-[17px] font-semibold tracking-tight">Details</h2>
        <CompanyForm company={company} canEdit={isStaff || member.is_owner} />
      </section>
    </div>
  );
}
