'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import type { ProjectKind } from '@/types/db';
import {
  LIMIT_TONE, PROJECT_KINDS,
  day, limitState, relativeDays, statusNote, usage,
} from '@/components/admin/platform/record';

/**
 * The ledger of clients — the reason this console is opened at all.
 *
 * It is a list, not a stack of cards, and it is built for ten to fifty rows.
 * The client's name is the link to their record. Entering a client's admin is
 * NOT offered here: it is the act of leaving this console for theirs, and it
 * belongs on the page about that one client, next to the link to their public
 * site, where the two can be told apart. All a row carries is Manage.
 *
 * Nothing announces the healthy case. A client who is active, inside their
 * caps and being worked in prints a name, an address and four numbers — no
 * chip, no dot, no colour. The eye is therefore drawn only to the lines that
 * have something to say, which is the whole job of the screen.
 *
 * Everything time-relative is resolved on the SERVER (`daysToExpiry`,
 * `daysIdle`) so the browser can sort and filter without a clock that
 * disagrees with the render it is hydrating.
 */
export type CompanyRow = {
  id: string;
  name: string;
  slug: string;
  host: string;
  url: string;
  createdAt: string;
  /** Days since they were created — a brand-new empty tenant is not a problem. */
  ageDays: number;
  /** null when the company has no subscription row at all. */
  status: string | null;
  expiresAt: string | null;
  daysToExpiry: number | null;
  limitMode: 'total' | 'per_type';
  maxProjects: number | null;
  kindLimits: Partial<Record<ProjectKind, number>>;
  maxMembers: number | null;
  /** PUBLISHED projects — the figure the plan actually caps. */
  projects: number;
  /** Unpublished ones. Free, so reported beside the usage, never inside it. */
  drafts: number;
  byKind: Partial<Record<ProjectKind, number>>;
  members: number;
  units: number;
  lastActivity: string | null;
  daysIdle: number | null;
};

type SortKey = 'name' | 'projects' | 'members' | 'units' | 'activity' | 'term';

const STATUS_FILTERS = [
  { value: 'all', label: 'Every status' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'deleted', label: 'Soft-deleted' },
  { value: 'none', label: 'No subscription' },
];

/** Expiry inside this many days is worth surfacing before it fires. */
const EXPIRY_WARN_DAYS = 30;
/** No project or unit touched in this long reads as dormant. */
const IDLE_DAYS = 60;
/** Grace before an empty tenant counts as one that never got started. */
const ONBOARDING_DAYS = 14;
/**
 * Below this many clients there is nothing to search, filter or sort THROUGH —
 * the whole ledger is on one screen — so the controls simply do not render.
 * Chrome scales to the data; it does not sit there being chrome.
 */
const CONTROLS_FROM = 8;

/**
 * Severity decides a flag's emphasis and nothing else does. `inColumn` marks
 * the ones a column of the ledger already prints — they still COUNT towards
 * "needs a look", but printing them a second time beside the name would be
 * the same fact twice on one row.
 */
type Flag = { text: string; bad?: boolean; inColumn?: boolean };

/** Per-kind limit in per-type mode: a MISSING key is zero, never unlimited. */
function kindLimit(row: CompanyRow, kind: ProjectKind): number | null {
  if (row.limitMode !== 'per_type') return row.maxProjects;
  return row.kindLimits[kind] ?? 0;
}

/** The worst limit state across whichever mode is in force. */
function projectState(row: CompanyRow) {
  if (row.limitMode !== 'per_type') return limitState(row.projects, row.maxProjects);
  let worst: ReturnType<typeof limitState> = 'unlimited';
  const rank = { unlimited: 0, ok: 1, at: 2, over: 3 };
  for (const kind of PROJECT_KINDS) {
    const used = row.byKind[kind] ?? 0;
    const cap = kindLimit(row, kind) ?? 0;
    if (used === 0 && cap === 0) continue;
    const s = limitState(used, cap);
    if (rank[s] > rank[worst]) worst = s;
  }
  return worst;
}

/**
 * What must be readable without opening the company. `bad` means it is costing
 * money now (dark site, past expiry, a cap already breached); everything else
 * is worth knowing before it becomes that.
 */
function flagsFor(row: CompanyRow): Flag[] {
  const flags: Flag[] = [];
  const note = statusNote(row.status);
  if (note) flags.push({ text: note.text === 'Suspended' ? 'Site dark' : note.text, bad: note.bad });

  const p = projectState(row);
  if (p === 'over') flags.push({ text: 'over the project limit', bad: true });
  else if (p === 'at') flags.push({ text: 'at the project limit' });

  const m = limitState(row.members, row.maxMembers);
  if (m === 'over') flags.push({ text: 'over the member limit', bad: true });
  else if (m === 'at') flags.push({ text: 'at the member limit' });

  // The Term column prints the date and how far off it is, in full ink when it
  // is close and red once it is past — so the flag exists only to be counted.
  if (row.status === 'active' && row.daysToExpiry !== null) {
    if (row.daysToExpiry < 0) flags.push({ text: 'past expiry', bad: true, inColumn: true });
    else if (row.daysToExpiry <= EXPIRY_WARN_DAYS) {
      flags.push({ text: `expires ${relativeDays(row.daysToExpiry)}`, inColumn: true });
    }
  }

  if (row.projects === 0) {
    // A tenant made this week has not gone dormant — it has not started yet.
    if (row.ageDays >= ONBOARDING_DAYS) flags.push({ text: 'nothing built yet' });
  } else if (row.daysIdle !== null && row.daysIdle >= IDLE_DAYS) {
    // Last touched already says the date; this says why it matters.
    flags.push({ text: `idle ${row.daysIdle} days`, inColumn: true });
  }
  return flags;
}

interface Props {
  rows: CompanyRow[];
  /** The company platform staff are currently working inside, if any. */
  actingId: string | null;
}

export default function CompanyLedger({ rows, actingId }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'name', dir: 'asc',
  });
  const [attentionOnly, setAttentionOnly] = useState(false);

  /**
   * The whole row opens the client. The name stays a real <a>, so keyboard and
   * screen-reader users get a link and cmd/middle-click still opens a tab —
   * this only adds a target for a mouse that is already somewhere on the row.
   *
   * It stands down for anything that is already an interaction: a click on a
   * control inside the row, a modified click (the name link handles those), and
   * a click that ends a text selection — dragging across a phone number to copy
   * it must not navigate away from the number.
   */
  const openRow = useCallback((e: React.MouseEvent, id: string) => {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((e.target as HTMLElement).closest('a, button, input, select, textarea, label')) return;
    if ((window.getSelection()?.toString() ?? '').length > 0) return;
    router.push(`/admin/platform/companies/${id}`);
  }, [router]);

  const flagged = useMemo(() => new Map(rows.map((r) => [r.id, flagsFor(r)])), [rows]);
  const attention = useMemo(
    () => rows.filter((r) => (flagged.get(r.id)?.length ?? 0) > 0).length,
    [rows, flagged],
  );

  const showControls = rows.length >= CONTROLS_FROM;

  const view = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (q && !r.name.toLowerCase().includes(q) && !r.slug.includes(q)) return false;
      if (status !== 'all' && (r.status ?? 'none') !== status) return false;
      if (attentionOnly && (flagged.get(r.id)?.length ?? 0) === 0) return false;
      return true;
    });

    const dir = sort.dir === 'asc' ? 1 : -1;
    const by = (a: CompanyRow, b: CompanyRow): number => {
      switch (sort.key) {
        case 'term': {
          // No expiry sorts last either way: "never expires" is not "expires
          // furthest away", and it must not crowd out the dates that matter.
          const at = a.expiresAt ? Date.parse(a.expiresAt) : Infinity;
          const bt = b.expiresAt ? Date.parse(b.expiresAt) : Infinity;
          if (at === bt) return 0;
          if (at === Infinity) return 1;
          if (bt === Infinity) return -1;
          return (at - bt) * dir;
        }
        case 'projects': return (a.projects - b.projects) * dir;
        case 'units': return (a.units - b.units) * dir;
        case 'members': return (a.members - b.members) * dir;
        case 'activity': {
          const at = a.lastActivity ? Date.parse(a.lastActivity) : 0;
          const bt = b.lastActivity ? Date.parse(b.lastActivity) : 0;
          return (at - bt) * dir;
        }
        default: return a.name.localeCompare(b.name) * dir;
      }
    };
    // Name is the tiebreak everywhere, so the order is stable between renders.
    return [...filtered].sort((a, b) => by(a, b) || a.name.localeCompare(b.name));
  }, [rows, query, status, sort, attentionOnly, flagged]);

  const filtersOn = Boolean(query.trim()) || status !== 'all' || attentionOnly;
  const clear = () => { setQuery(''); setStatus('all'); setAttentionOnly(false); };

  function sortBy(key: SortKey) {
    setSort((s) => (
      s.key === key
        ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
        // Names read A–Z and a term reads soonest-first; every measure reads
        // biggest-first, because that is the question being asked of it.
        : { key, dir: key === 'name' || key === 'term' ? 'asc' : 'desc' }
    ));
  }

  return (
    <div>
      {showControls && (
        <div className="mb-5 flex flex-wrap items-center gap-2.5">
          <input
            className="pl-field w-full sm:w-[230px]"
            type="search"
            placeholder="Find a client"
            aria-label="Find a client"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="pl-field w-auto"
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {STATUS_FILTERS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          {/* Headers do the sorting where there are headers to click. */}
          <select
            className="pl-field w-auto lg:hidden"
            aria-label="Sort"
            value={`${sort.key}:${sort.dir}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(':') as [SortKey, 'asc' | 'desc'];
              setSort({ key, dir });
            }}
          >
            <option value="name:asc">Name, A–Z</option>
            <option value="term:asc">Term, soonest first</option>
            <option value="activity:asc">Quietest first</option>
            <option value="units:desc">Most units</option>
            <option value="projects:desc">Most projects</option>
          </select>
          {attention > 0 && (
            <button
              type="button"
              onClick={() => setAttentionOnly((v) => !v)}
              aria-pressed={attentionOnly}
              // The pressed look lives in CSS, not in utilities: a font-size or
              // colour utility on a control silently loses to the unlayered
              // element rule in globals.css. See the note at the end of it.
              className="pl-btn pl-btn-quiet"
            >
              Needs a look ({attention})
            </button>
          )}
          {filtersOn && (
            <button type="button" className="pl-btn pl-btn-quiet" onClick={clear}>Clear</button>
          )}
        </div>
      )}

      {view.length === 0 ? (
        <div className="border-t border-[color:var(--pl-line)] pt-8">
          <p className="pl-lead">
            {attentionOnly ? 'Nothing flagged.' : 'Nothing matches that.'}
          </p>
          <button type="button" className="pl-btn pl-btn-ghost mt-4" onClick={clear}>
            Clear filters
          </button>
        </div>
      ) : (
        <>
          {/*
            ── lg and up: the ledger proper ───────────────────────────────
            Not one column width is measured out here. `pl-col-grow` on Client
            asks for the whole table, so auto layout fits every other column to
            its own content and hands Client the remainder — which holds at two
            rows and at fifty. `pl-col-num` goes on the header AND its cells, so
            a figure and the word above it cannot end up on two different axes.
          */}
          <table className="pl-table hidden lg:table">
            <thead>
              <tr>
                <Th sortKey="name" sort={sort} onSort={sortBy} className="pl-col-grow pl-0">Client</Th>
                <Th sortKey="projects" sort={sort} onSort={sortBy} className="pl-col-num">Projects</Th>
                <Th sortKey="members" sort={sort} onSort={sortBy} className="pl-col-num">Members</Th>
                <Th sortKey="units" sort={sort} onSort={sortBy} className="pl-col-num">Units</Th>
                <Th sortKey="activity" sort={sort} onSort={sortBy} className="pl-col-fit">Last touched</Th>
                <Th sortKey="term" sort={sort} onSort={sortBy} className="pl-col-fit">Term</Th>
              </tr>
            </thead>
            <tbody>
              {view.map((row) => (
                <tr
                  key={row.id}
                  className="pl-row pl-row-open"
                  onClick={(e) => openRow(e, row.id)}
                >
                  <td className="pl-col-grow pl-0">
                    <Identity row={row} flags={flagged.get(row.id) ?? []} inside={actingId === row.id} />
                  </td>
                  <td className={`pl-col-num pl-num text-[13px] ${LIMIT_TONE[projectState(row)]}`}>
                    {row.limitMode === 'per_type' ? row.projects : usage(row.projects, row.maxProjects)}
                  </td>
                  <td className={`pl-col-num pl-num text-[13px] ${LIMIT_TONE[limitState(row.members, row.maxMembers)]}`}>
                    {usage(row.members, row.maxMembers)}
                  </td>
                  <td className="pl-col-num pl-num text-[13px]">
                    {row.units.toLocaleString('en-IN')}
                  </td>
                  <td className="pl-col-fit"><Touched row={row} /></td>
                  <td className="pl-col-fit"><Term row={row} /></td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* ── below lg: the same list, read down instead of across ──────── */}
          <ul className="border-t border-[color:var(--pl-line)] lg:hidden">
            {view.map((row) => (
              <li
                key={row.id}
                className="pl-row-open border-b border-[color:var(--pl-line-soft)] py-4"
                onClick={(e) => openRow(e, row.id)}
              >
                <Identity row={row} flags={flagged.get(row.id) ?? []} inside={actingId === row.id} />
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5">
                  <Reading label="Projects" tone={LIMIT_TONE[projectState(row)]}>
                    {row.limitMode === 'per_type' ? row.projects : usage(row.projects, row.maxProjects)}
                  </Reading>
                  <Reading label="Members" tone={LIMIT_TONE[limitState(row.members, row.maxMembers)]}>
                    {usage(row.members, row.maxMembers)}
                  </Reading>
                  <Reading label="Units">{row.units.toLocaleString('en-IN')}</Reading>
                  {/* The two readings that carry weight on the wide ledger keep
                      it here: a term about to fire must look different on a
                      phone too, and there is no colour to spend on it. */}
                  <Reading
                    label="Last touched"
                    tone={row.daysIdle !== null && row.daysIdle >= IDLE_DAYS ? 'font-semibold' : ''}
                  >
                    {row.lastActivity
                      ? `${day(row.lastActivity)}, ${relativeDays(-(row.daysIdle ?? 0))}`
                      : 'never'}
                  </Reading>
                  <Reading label="Term" tone={termTone(row)}>
                    {row.expiresAt
                      ? `${day(row.expiresAt)}${row.daysToExpiry !== null ? `, ${relativeDays(row.daysToExpiry)}` : ''}`
                      : 'no expiry'}
                  </Reading>
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ── cells ──────────────────────────────────────────────────────────────── */

function Identity({ row, flags, inside }: { row: CompanyRow; flags: Flag[]; inside: boolean }) {
  const shown = flags.filter((f) => !f.inColumn);
  const bad = shown.some((f) => f.bad);
  return (
    <>
      <span className="flex flex-wrap items-baseline gap-x-2.5">
        <Link
          href={`/admin/platform/companies/${row.id}`}
          className="text-[15px] font-semibold tracking-[-0.011em] hover:underline"
        >
          {row.name}
        </Link>
        {/* At most ONE row can carry this, so emerald is safe here in a way a
            per-row state marker never would be: it cannot become a column of
            green that reads as inventory availability. */}
        {inside && <span className="pl-act-t text-[12px] font-semibold">inside now</span>}
      </span>
      <a
        href={row.url}
        target="_blank"
        rel="noreferrer"
        className="pl-num pl-link mt-0.5 block w-fit text-[12px] text-[color:var(--pl-muted)]"
      >
        {row.host}
      </a>
      {shown.length > 0 && (
        <p className={`mt-1 text-[12px] ${bad ? 'pl-alert-t font-medium' : 'text-[color:var(--pl-ink-2)]'}`}>
          {shown.map((f) => f.text).join(', ')}
        </p>
      )}
    </>
  );
}

function Reading({ label, tone = '', children }: {
  label: string; tone?: string; children: React.ReactNode;
}) {
  return (
    <>
      <dt className="pl-micro">{label}</dt>
      <dd className={`pl-num m-0 text-[13px] ${tone}`}>{children}</dd>
    </>
  );
}

/** Past expiry is the only red; merely close takes weight instead. */
function termTone(row: CompanyRow): string {
  const d = row.daysToExpiry;
  if (!row.expiresAt || d === null) return '';
  if (d < 0) return 'pl-alert-t font-semibold';
  return d <= EXPIRY_WARN_DAYS ? 'font-semibold' : '';
}

function Touched({ row }: { row: CompanyRow }) {
  if (!row.lastActivity) return <p className="pl-meta">Never</p>;
  const dormant = row.daysIdle !== null && row.daysIdle >= IDLE_DAYS;
  return (
    <>
      <p className={`pl-num text-[13px] ${dormant ? 'font-semibold' : ''}`}>{day(row.lastActivity)}</p>
      {row.daysIdle !== null && <p className="pl-micro">{relativeDays(-row.daysIdle)}</p>}
    </>
  );
}

function Term({ row }: { row: CompanyRow }) {
  if (!row.expiresAt) return <p className="pl-meta">No expiry</p>;
  const d = row.daysToExpiry;
  const past = d !== null && d < 0;
  const soon = d !== null && d >= 0 && d <= EXPIRY_WARN_DAYS;
  return (
    <>
      <p className={`pl-num text-[13px] ${past ? 'pl-alert-t font-semibold' : soon ? 'font-semibold' : ''}`}>
        {day(row.expiresAt)}
      </p>
      {d !== null && (
        <p className={`text-[12px] ${past ? 'pl-alert-t' : 'text-[color:var(--pl-faint)]'}`}>
          {relativeDays(d)}
        </p>
      )}
    </>
  );
}

/**
 * A column heading. `className` carries the column's ROLE and is the same
 * string the cells below get — that is what keeps a heading and its figures on
 * one axis, rather than two alignments set in two places that drift apart.
 */
function Th({
  children, sortKey, sort, onSort, className = '',
}: {
  children: React.ReactNode;
  sortKey: SortKey;
  sort: { key: SortKey; dir: 'asc' | 'desc' };
  onSort: (k: SortKey) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={className}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        data-active={active || undefined}
        className="pl-sort"
      >
        {children}
        {active && (
          <span aria-hidden className="text-[8px] leading-none">
            {sort.dir === 'asc' ? '▲' : '▼'}
          </span>
        )}
      </button>
    </th>
  );
}
