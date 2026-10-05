import Link from 'next/link';
import { headers } from 'next/headers';
import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import { tenantUrls } from '@/lib/acting-company';
import CompanyLedger, { type CompanyRow } from '@/components/admin/platform/CompanyLedger';
import { daysUntil, parseKindLimits } from '@/components/admin/platform/record';
import type { Company, CompanySubscription, ProjectKind } from '@/types/db';

/**
 * Companies — the platform landing, and the only list of clients there is.
 *
 * It answers the first two questions this console exists for: who is here and
 * whether they are actually using it, and whose contract is a revenue event
 * soon. There is no page of counts in front of it and no summary line above
 * it; a total nobody acts on is a line nobody reads.
 *
 * Usage is real, not implied: projects against the cap that was sold, active
 * members against theirs, units, and the last time anything was touched. A
 * dormant client is legible at a glance.
 */
export const dynamic = 'force-dynamic';

type ProjectLite = {
  id: string; company_id: string; kind: ProjectKind;
  is_published: boolean; updated_at: string;
};
type MemberLite = { id: string; company_id: string | null; is_active: boolean };

/** Bounded fan-out: one cheap query per company, a few at a time. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += limit) {
    out.push(...await Promise.all(items.slice(i, i + limit).map(fn)));
  }
  return out;
}

export default async function PlatformPage() {
  // The (platform) layout has already proved the caller is staff and cleared
  // the password gate; this only needs the acting scope for the ledger's
  // "inside now" marker.
  const { company: actingCompany } = await requireMember();

  const host = (await headers()).get('host');
  const db = await createServerClient();

  const [{ data: companies }, { data: subs }, { data: projects }, { data: members }] =
    await Promise.all([
      db.from('companies').select('id,slug,name,created_at').order('name'),
      db.from('company_subscriptions').select('*'),
      db.from('projects').select('id,company_id,kind,is_published,updated_at'),
      db.from('members').select('id,company_id,is_active'),
    ]);

  const list = (companies as Pick<Company, 'id' | 'slug' | 'name' | 'created_at'>[] | null) ?? [];
  const subFor = new Map(
    ((subs as CompanySubscription[] | null) ?? []).map((s) => [s.company_id, s]),
  );

  const projectList = (projects as ProjectLite[] | null) ?? [];
  const memberList = (members as MemberLite[] | null) ?? [];

  /**
   * Units are counted per company rather than pulled down: PostgREST caps a
   * plain select, so "select every unit and group in JS" would quietly
   * under-report the busiest tenant — the one it matters most to get right.
   * The same round trip returns the most recently touched unit, which is the
   * honest activity signal (a sales desk moves unit status, not project rows).
   */
  const unitStats = await mapLimit(list, 8, async (c) => {
    const { data, count } = await db
      .from('units')
      .select('updated_at', { count: 'exact' })
      .eq('company_id', c.id)
      .order('updated_at', { ascending: false })
      .limit(1);
    return { id: c.id, units: count ?? 0, lastUnitAt: data?.[0]?.updated_at ?? null };
  });
  const unitsFor = new Map(unitStats.map((u) => [u.id, u]));

  const now = Date.now();

  const rows: CompanyRow[] = list.map((c) => {
    const sub = subFor.get(c.id) ?? null;
    const mine = projectList.filter((p) => p.company_id === c.id);
    // The plan caps PUBLISHED projects — drafts are free — so the figure that
    // sits against the limit counts live ones. Activity still reads every
    // project: a client working on a draft is not a dormant client.
    const live = mine.filter((p) => p.is_published);
    const byKind: Partial<Record<ProjectKind, number>> = {};
    let lastProjectAt: string | null = null;
    for (const p of live) byKind[p.kind] = (byKind[p.kind] ?? 0) + 1;
    for (const p of mine) {
      if (!lastProjectAt || p.updated_at > lastProjectAt) lastProjectAt = p.updated_at;
    }

    const stats = unitsFor.get(c.id);
    const lastUnitAt = stats?.lastUnitAt ?? null;
    const lastActivity =
      lastProjectAt && lastUnitAt
        ? (lastProjectAt > lastUnitAt ? lastProjectAt : lastUnitAt)
        : (lastProjectAt ?? lastUnitAt);

    const urls = tenantUrls(c.slug, host);
    const idle = daysUntil(lastActivity, now);

    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      host: urls.tenantHost,
      url: urls.tenantUrl,
      createdAt: c.created_at,
      ageDays: Math.max(0, -(daysUntil(c.created_at, now) ?? 0)),
      status: sub?.status ?? null,
      expiresAt: sub?.expires_at ?? null,
      daysToExpiry: daysUntil(sub?.expires_at ?? null, now),
      limitMode: sub?.project_limit_mode === 'per_type' ? 'per_type' : 'total',
      maxProjects: sub?.max_projects ?? null,
      kindLimits: parseKindLimits(sub?.max_projects_by_kind),
      maxMembers: sub?.max_members ?? null,
      projects: live.length,
      drafts: mine.length - live.length,
      byKind,
      members: memberList.filter((m) => m.company_id === c.id && m.is_active).length,
      units: stats?.units ?? 0,
      lastActivity,
      daysIdle: idle === null ? null : Math.max(0, -idle),
    };
  });

  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-7 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
        <h1 className="pl-title-lg">Companies</h1>
        <Link href="/admin/platform/companies/new" className="pl-btn">New company</Link>
      </header>

      {rows.length === 0
        ? <FirstRun />
        : <CompanyLedger rows={rows} actingId={actingCompany?.id ?? null} />}
    </div>
  );
}

/**
 * Nothing here yet — which on this console means the platform has no clients
 * at all. One line and the action, not an illustration and not a card.
 */
function FirstRun() {
  return (
    <div className="max-w-[58ch] border-t border-[color:var(--pl-line)] pt-8">
      <p className="pl-lead">No clients yet. Creating one puts their site and admin live.</p>
      <Link href="/admin/platform/companies/new" className="pl-btn mt-5">
        Create the first company
      </Link>
    </div>
  );
}
