import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import { isUuid, tenantUrls } from '@/lib/acting-company';
import { projectCap } from '@/lib/limits';
import { EnterButton } from '@/components/admin/platform/bits';
import DangerZone from '@/components/admin/platform/DangerZone';
import LifecycleClock from '@/components/admin/platform/LifecycleClock';
import MembersPanel from '@/components/admin/platform/MembersPanel';
import OwnerPanel from '@/components/admin/platform/OwnerPanel';
import RecordForm from '@/components/admin/platform/RecordForm';
import StatusControl from '@/components/admin/platform/StatusControl';
import {
  KIND_LABEL, LIMIT_TONE, PROJECT_KINDS,
  day, lifecycle, limitState, statusNote, usage,
} from '@/components/admin/platform/record';
import type { Company, CompanySubscription, Member, ProjectKind } from '@/types/db';

/**
 * Manage one company: the whole record, the lifecycle clock, the owner's
 * account, its people, and the two irreversible acts (suspend, delete).
 *
 * The layout splits along a real seam. The right rail holds what is TRUE right
 * now — the status, the clock, what they are using — and never moves while you
 * work. The main column holds what you CHANGE. That way the consequence of an
 * edit stays on screen beside the edit itself.
 *
 * Nothing on this page is a card. Sections are a serif head, a rule, and their
 * content on the ivory; the only filled surfaces are the confirmations, which
 * are things you opened.
 */
export const dynamic = 'force-dynamic';

type ProjectLite = {
  id: string; name: string; slug: string; kind: ProjectKind; is_published: boolean;
};

export default async function CompanyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { company: actingCompany } = await requireMember();
  if (!isUuid(id)) notFound();

  const host = (await headers()).get('host');
  const db = await createServerClient();

  const { data: row } = await db.from('companies').select('*').eq('id', id).maybeSingle();
  const company = row as Company | null;
  if (!company) notFound();

  // Counts, not adjectives: the delete confirmation has to say exactly what is
  // about to be destroyed, and head:true keeps that to cheap queries.
  const [
    { data: subRow }, { data: members }, { data: projects },
    { count: unitCount }, { count: enquiryCount }, { count: landmarkCount },
  ] = await Promise.all([
    db.from('company_subscriptions').select('*').eq('company_id', company.id).maybeSingle(),
    db.from('members').select('*').eq('company_id', company.id).order('email'),
    db.from('projects').select('id,name,slug,kind,is_published').eq('company_id', company.id).order('created_at'),
    db.from('units').select('id', { count: 'exact', head: true }).eq('company_id', company.id),
    db.from('enquiries').select('id', { count: 'exact', head: true }).eq('company_id', company.id),
    db.from('landmarks').select('id', { count: 'exact', head: true }).eq('company_id', company.id),
  ]);

  const sub = (subRow as CompanySubscription | null) ?? null;
  const urls = tenantUrls(company.slug, host);
  const projectList = (projects as ProjectLite[] | null) ?? [];
  const memberList = (members as Member[] | null) ?? [];
  const activeMembers = memberList.filter((m) => m.is_active).length;
  // Oldest first: /owner-password resets the FIRST active owner, so the account
  // this page names must be the same one that route would actually change.
  const owners = memberList
    .filter((m) => m.is_owner && m.is_active)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  // The plan caps PUBLISHED projects; drafts are unlimited. So every reading
  // that sits against a limit counts published rows, and the draft count is
  // reported separately rather than folded into the usage figure.
  const live = projectList.filter((p) => p.is_published);
  const drafts = projectList.length - live.length;

  const byKind: Partial<Record<ProjectKind, number>> = {};
  for (const p of live) byKind[p.kind] = (byKind[p.kind] ?? 0) + 1;

  const now = Date.now();
  const clock = lifecycle(sub);
  const note = statusNote(sub?.status);
  const memberState = limitState(activeMembers, sub?.max_members ?? null);
  const projectState = sub?.project_limit_mode === 'per_type'
    ? 'ok' as const
    : limitState(live.length, sub?.max_projects ?? null);

  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 py-8 sm:px-8 sm:py-10">
      <Link href="/admin/platform" className="pl-btn pl-btn-quiet -ml-1.5 mb-5">
        <span aria-hidden>←</span> Companies
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="pl-title-lg">{company.name}</h1>
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="pl-micro">Client since {day(company.created_at)}</span>
            {note && (
              <span className={`text-[12.5px] font-semibold ${note.bad ? 'pl-alert-t' : ''}`}>
                {note.text}
              </span>
            )}
          </p>
        </div>

        {/*
          The two ways out of this console, and they are deliberately not the
          same KIND of thing. Entering borrows their identity and changes what
          this session is, so it is a control — bordered, and it says whose
          admin. Their site is a page anyone with the link can see, so it is a
          link, in a new tab, printing the address it goes to. Weight would only
          say which matters more; kind says which one puts you inside.
        */}
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <EnterButton
            companyId={company.id}
            current={actingCompany?.id === company.id}
            label="Enter their admin"
            className="pl-btn pl-btn-ghost"
          />
          <a
            href={urls.tenantUrl}
            target="_blank"
            rel="noreferrer"
            className="flex flex-wrap items-baseline gap-x-2 text-[12.5px] text-[color:var(--pl-muted)]"
          >
            <span className="pl-link">
              View their site<span aria-hidden> ↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </span>
            <span className="pl-num break-all text-[12px]">{urls.tenantHost}</span>
          </a>
        </div>
      </header>

      <div className="mt-9 grid gap-x-10 gap-y-9 lg:grid-cols-[minmax(0,1fr)_296px] lg:items-start">
        {/* ── what you change ─────────────────────────────────────────── */}
        <div className="order-2 flex min-w-0 flex-col gap-9 lg:order-1">
          <Section title="Record">
            <RecordForm
              companyId={company.id}
              name={company.name}
              host={urls.tenantHost}
              subscription={sub}
              usage={{ projects: live.length, byKind, members: activeMembers }}
            />
          </Section>

          <Section title="Owner">
            <OwnerPanel
              companyId={company.id}
              companyName={company.name}
              owners={owners}
              adminUrl={urls.adminUrl}
              adminHost={urls.adminHost}
            />
          </Section>

          <Section title="Members">
            <MembersPanel
              companyId={company.id}
              members={memberList}
              maxMembers={sub?.max_members ?? null}
            />
          </Section>

          <Section title="Projects">
            {sub?.project_limit_mode === 'per_type' && (
              <dl className="mb-4 flex flex-wrap gap-x-7 gap-y-1.5">
                {PROJECT_KINDS.map((kind) => {
                  const used = byKind[kind] ?? 0;
                  const cap = projectCap(sub, kind);
                  if (used === 0 && (cap ?? 0) === 0) return null;
                  return (
                    <div key={kind}>
                      <dt className="pl-micro">{KIND_LABEL[kind]}</dt>
                      <dd className={`pl-num m-0 text-[13px] ${LIMIT_TONE[limitState(used, cap)]}`}>
                        {usage(used, cap)}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
            {projectList.length === 0 ? (
              <p className="pl-lead">Nothing built yet.</p>
            ) : (
              <ul className="border-t border-[color:var(--pl-line-soft)]">
                {projectList.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[color:var(--pl-line-soft)] py-2.5"
                  >
                    <Link href={`/admin/projects/${p.id}`} className="text-[13.5px] font-semibold hover:underline">
                      {p.name}
                    </Link>
                    <span className="pl-num pl-micro">/{p.slug}</span>
                    <span className="pl-meta ml-auto">
                      {KIND_LABEL[p.kind] ?? p.kind}
                      {!p.is_published && <span className="pl-micro"> · draft</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <section className="border-t border-[color:var(--pl-line)] pt-6">
            <DangerZone
              companyId={company.id}
              name={company.name}
              slug={company.slug}
              counts={{
                projects: projectList.length,
                units: unitCount ?? 0,
                enquiries: enquiryCount ?? 0,
                members: memberList.length,
                landmarks: landmarkCount ?? 0,
              }}
            />
          </section>
        </div>

        {/* ── what is true now ────────────────────────────────────────── */}
        <aside className="order-1 flex flex-col gap-8 lg:sticky lg:top-10 lg:order-2 lg:border-l lg:border-[color:var(--pl-line-soft)] lg:pl-8">
          <section>
            <h2 className="pl-h2">Status</h2>
            {/* No hint under the heading: picking a status opens a confirmation
                that spells out what that particular one does to this particular
                client, which is where the sentence is actually needed. */}
            <div className="mt-3.5">
              <StatusControl
                companyId={company.id}
                name={company.name}
                status={sub?.status ?? null}
                graceDays={clock.graceDays}
              />
            </div>
            <div className="mt-5 border-t border-[color:var(--pl-line-soft)] pt-4">
              <LifecycleClock
                lifecycle={clock}
                status={sub?.status ?? null}
                hasSubscription={Boolean(sub)}
                now={now}
              />
            </div>
          </section>

          <section>
            <h2 className="pl-h2">In use</h2>
            <dl className="mt-3 flex flex-col">
              <Reading
                label="Published"
                value={sub?.project_limit_mode === 'per_type'
                  ? String(live.length)
                  : usage(live.length, sub?.max_projects ?? null)}
                tone={LIMIT_TONE[projectState]}
                note={drafts ? `${drafts} draft${drafts === 1 ? '' : 's'}` : undefined}
              />
              <Reading
                label="Members"
                value={usage(activeMembers, sub?.max_members ?? null)}
                tone={LIMIT_TONE[memberState]}
                note={memberList.length - activeMembers > 0
                  ? `${memberList.length - activeMembers} inactive`
                  : undefined}
              />
              <Reading label="Units" value={(unitCount ?? 0).toLocaleString('en-IN')} />
              <Reading label="Buyer enquiries" value={(enquiryCount ?? 0).toLocaleString('en-IN')} />
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

/**
 * A section is a serif head, a rule, and its content. There is no subtitle
 * slot: Record, Owner, Members and Projects are nouns an operator already
 * understands, and a line under each of them explaining what a name field is
 * would be four paragraphs saying nothing.
 */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-[color:var(--pl-line)] pt-6">
      <h2 className="pl-h2">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Reading({ label, value, note, tone = '' }: {
  label: string; value: string; note?: string; tone?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-[color:var(--pl-line-soft)] py-2 last:border-b-0">
      <dt className="pl-meta">{label}</dt>
      <dd className="m-0 text-right">
        <span className={`pl-num text-[13.5px] ${tone}`}>{value}</span>
        {note && <span className="pl-micro block">{note}</span>}
      </dd>
    </div>
  );
}
