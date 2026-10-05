'use client';

import { Fragment, useDeferredValue, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SAAS_LEAD_STATUSES } from '@/types/db';
import type { SaasLead, SaasLeadStatus } from '@/types/db';
import { CopyButton, Message } from '@/components/admin/platform/bits';
import { day } from '@/components/admin/platform/record';

/**
 * A lead as the rows actually arrive. `converted_company_id` comes with the
 * super-admin migration, so until that is applied the field is simply absent —
 * optional here rather than assumed, which is why nothing dereferences it.
 */
export type SaasLeadRow =
  Omit<SaasLead, 'converted_company_id'> & { converted_company_id?: string | null };

export interface CompanyLite { id: string; name: string; slug: string }

interface Props {
  leads: SaasLeadRow[];
  /** id → company, for leads that already became one. */
  companies: Record<string, CompanyLite>;
  /** True when the read hit its cap, so the list is not the whole table. */
  truncated: boolean;
}

const STATUS_LABEL: Record<SaasLeadStatus, string> = {
  new: 'New', contacted: 'Contacted', won: 'Won', lost: 'Lost', converted: 'Converted',
};

type SortKey = 'name' | 'company' | 'city' | 'status' | 'created';

/**
 * Below this many leads the whole pipeline is on one screen, so the search and
 * the filter do not render — there is nothing to search through.
 */
const CONTROLS_FROM = 8;

/** Pipeline order, so sorting by status walks the funnel rather than the alphabet. */
const STATUS_ORDER: Record<SaasLeadStatus, number> = {
  new: 0, contacted: 1, won: 2, lost: 3, converted: 4,
};

/**
 * Our own sales pipeline: who asked to buy BookSFT, and where each of them got
 * to. Filter, sort, change the status, keep a note, convert one into a company,
 * or delete it for good.
 *
 * Filtering and sorting happen here rather than on the server: the whole table
 * is a few hundred rows of ours, one read serves every view of it, and a
 * pipeline you re-filter twenty times an hour should not make twenty round
 * trips. Converted leads are out of the default view but never out of the
 * table — "All, including converted" brings the history back.
 *
 * Every write goes through /api/admin/saas-leads/[id]. `saas_leads` has RLS on
 * with no policy for a browser session, and PostgREST answers a filtered-away
 * write with 204: a supabase-js update from here would report success and
 * change nothing.
 */
export default function LeadTable({ leads, companies, truncated }: Props) {
  const router = useRouter();

  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const [statusFilter, setStatusFilter] = useState<string>('open');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'created', dir: 'desc',
  });

  // Applied on top of the server rows so an edit shows immediately, and stays
  // correct after router.refresh() repaints with the same values.
  const [edits, setEdits] = useState<Record<string, Partial<SaasLeadRow>>>({});
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());

  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const rows = useMemo(
    () => leads
      .filter((l) => !removed.has(l.id))
      .map((l) => (edits[l.id] ? { ...l, ...edits[l.id] } : l)),
    [leads, edits, removed],
  );

  const tally = useMemo(() => {
    const t: Partial<Record<SaasLeadStatus, number>> = {};
    rows.forEach((l) => { t[l.status] = (t[l.status] ?? 0) + 1; });
    return t;
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const out = rows.filter((l) => {
      if (statusFilter === 'open') { if (l.status === 'converted') return false; }
      else if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (needle) {
        const hay = `${l.name} ${l.company_name ?? ''} ${l.phone} ${l.city ?? ''} ${l.notes ?? ''}`;
        if (!hay.toLowerCase().includes(needle)) return false;
      }
      return true;
    });

    const dir = sort.dir === 'asc' ? 1 : -1;
    // A blank is not a small value: empty cells sort to the end either way,
    // rather than forming a block of nothing at the top of a descending sort.
    const str = (a: string | null, b: string | null) =>
      !a && !b ? 0 : !a ? 1 : !b ? -1 : a.localeCompare(b, undefined, { numeric: true }) * dir;

    return [...out].sort((a, b) => {
      switch (sort.key) {
        case 'name': return str(a.name, b.name) || str(a.created_at, b.created_at);
        case 'company': return str(a.company_name, b.company_name) || str(a.name, b.name);
        case 'city': return str(a.city, b.city) || str(a.name, b.name);
        case 'status': {
          const c = (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]) * dir;
          return c || b.created_at.localeCompare(a.created_at);
        }
        default: return (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0) * dir;
      }
    });
  }, [rows, query, statusFilter, sort]);

  const openCount = useMemo(
    () => rows.filter((l) => l.status !== 'converted').length,
    [rows],
  );

  const filtersOn = Boolean(q.trim()) || statusFilter !== 'open';

  function sortBy(key: SortKey) {
    setSort((s) => (
      s.key === key
        ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'created' ? 'desc' : 'asc' }
    ));
  }

  async function patch(lead: SaasLeadRow, body: Partial<SaasLeadRow>, said: string) {
    setBusy(lead.id); setError(null); setNote(null);
    const res = await fetch(`/api/admin/saas-leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const out = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { setError(out.error ?? 'Could not save that.'); return false; }
    setEdits((prev) => ({ ...prev, [lead.id]: { ...prev[lead.id], ...body } }));
    setNote(out.warning ?? said);
    router.refresh();
    return true;
  }

  async function remove(lead: SaasLeadRow) {
    setBusy(lead.id); setError(null); setNote(null);
    const res = await fetch(`/api/admin/saas-leads/${lead.id}`, { method: 'DELETE' });
    const out = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { setError(out.error ?? 'Could not remove that lead.'); return; }
    setRemoved((prev) => new Set(prev).add(lead.id));
    setConfirming(null);
    setNote(`${lead.name} was deleted.`);
    router.refresh();
  }

  async function saveNote(lead: SaasLeadRow) {
    const ok = await patch(lead, { notes: noteDraft.trim() || null }, 'Note saved.');
    if (ok) setNoteFor(null);
  }

  return (
    // h-full, not h-dvh: the platform shell has already subtracted its nav, so
    // the table box ends exactly where the viewport does.
    <div className="flex h-full min-w-0 flex-col">
      <header className="shrink-0 border-b border-[color:var(--pl-line)] px-5 pb-4 pt-8 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h1 className="pl-title-lg">BookSFT leads</h1>
          {rows.length > 0 && (
            <p className="pl-num pl-meta">
              {filtered.length === rows.length
                ? `${rows.length} lead${rows.length === 1 ? '' : 's'}`
                : `${filtered.length} of ${rows.length}`}
            </p>
          )}
        </div>
        {/* No line under the title: the rows are people who asked about
            BookSFT, and nothing on this screen suggests otherwise. */}

        {/* Two leads need no search box. The controls appear once there is
            something to search THROUGH. */}
        {rows.length >= CONTROLS_FROM && (
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <input
              className="pl-field w-full sm:w-[240px]"
              type="search"
              placeholder="Name, company, phone, city"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search leads"
            />
            <select
              className="pl-field w-auto max-w-full"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
            >
              <option value="open">Open leads{openCount ? ` (${openCount})` : ''}</option>
              <option value="all">All, including converted</option>
              {SAAS_LEAD_STATUSES.filter((st) => tally[st]).map((st) => (
                <option key={st} value={st}>{STATUS_LABEL[st]} ({tally[st]})</option>
              ))}
            </select>
            {filtersOn && (
              <button
                type="button"
                onClick={() => { setQ(''); setStatusFilter('open'); }}
                className="pl-btn pl-btn-quiet"
              >
                Clear
              </button>
            )}
          </div>
        )}

        {(error || note) && (
          <div className="mt-3">
            <Message tone={error ? 'bad' : 'ok'}>{error ?? note}</Message>
          </div>
        )}
      </header>

      {/*
        Same column system as the ledger: `pl-col-grow` on the two prose columns
        takes the slack, everything else fits its own content, and each role
        class is on the header AND its cells so the two cannot drift. The
        min-width is the floor of the scroll box the table already sits in —
        below it the table scrolls rather than crushing. `pl-table-mid` because
        these cells hold a dropdown and buttons, which have no baseline worth
        sharing with the row.
      */}
      <div className="min-h-0 min-w-0 flex-1 overflow-auto">
        {rows.length === 0 ? (
          <div className="max-w-[58ch] px-5 pt-10 sm:px-8">
            <p className="pl-lead">Nothing has come in yet.</p>
          </div>
        ) : (
          <table className="pl-table pl-table-mid hidden min-w-[900px] lg:table">
            <thead>
              <tr>
                <Th sortKey="name" sort={sort} onSort={sortBy} className="pl-col-grow pl-5 sm:pl-8">Lead</Th>
                <Th sortKey="company" sort={sort} onSort={sortBy} className="pl-col-fit">Company</Th>
                <Th className="pl-col-fit">Phone</Th>
                <Th sortKey="city" sort={sort} onSort={sortBy} className="pl-col-fit">City</Th>
                <Th sortKey="status" sort={sort} onSort={sortBy} className="pl-col-fit">Status</Th>
                <Th sortKey="created" sort={sort} onSort={sortBy} className="pl-col-fit">Received</Th>
                <Th className="pl-col-act pr-5 sm:pr-8">Outcome</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 sm:px-8">
                    <p className="pl-lead">Nothing matches these filters.</p>
                    <button
                      type="button"
                      className="pl-btn pl-btn-ghost mt-3"
                      onClick={() => { setQ(''); setStatusFilter('open'); }}
                    >
                      Clear filters
                    </button>
                  </td>
                </tr>
              ) : filtered.map((l) => {
                const company = l.converted_company_id
                  ? companies[l.converted_company_id] ?? null
                  : null;
                const isBusy = busy === l.id;
                return (
                  <Fragment key={l.id}>
                    {/* A note belongs to its lead, so the hairline between the
                        two is dropped and the pair reads as one entry. */}
                    <tr className={`group ${
                      noteFor === l.id || l.notes ? '[&>td]:border-b-0' : ''
                    }`}>
                      <td className="pl-col-grow pl-5 text-[13.5px] font-semibold sm:pl-8">{l.name}</td>
                      <td className="pl-col-fit text-[12.5px]">
                        {l.company_name ?? <span className="text-[color:var(--pl-faint)]">—</span>}
                      </td>
                      {/* The number is the point of the row: it is the biggest
                          thing in it, it dials, and it copies. */}
                      <td className="pl-col-fit">
                        <span className="flex items-center gap-1.5">
                          <a href={`tel:${l.phone}`} className="pl-num pl-link text-[14px] font-semibold">
                            {l.phone}
                          </a>
                          {/* Eight identical Copy buttons down a column is
                              eight pieces of chrome; on a pointer device it
                              appears on the row you are actually on. Touch
                              keeps it, because there is no hover to reveal it. */}
                          <CopyButton
                            value={l.phone}
                            label="Copy"
                            className="pl-btn pl-btn-quiet transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100"
                            title={`Copy ${l.phone}`}
                          />
                        </span>
                      </td>
                      <td className="pl-col-fit text-[12.5px] text-[color:var(--pl-muted)]">{l.city ?? '—'}</td>
                      <td className="pl-col-fit">
                        <select
                          value={l.status}
                          disabled={isBusy}
                          aria-label={`Status of ${l.name}`}
                          onChange={(e) => {
                            const next = e.target.value as SaasLeadStatus;
                            patch(l, { status: next }, `${l.name} → ${STATUS_LABEL[next]}.`);
                          }}
                          className="pl-field pl-field-sm w-auto py-1"
                        >
                          {SAAS_LEAD_STATUSES.map((s) => (
                            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                          ))}
                        </select>
                      </td>
                      {/* day() is UTC-pinned and two-digit, so the column
                          aligns and the server render and its hydration cannot
                          disagree about which calendar day this was. */}
                      <td className="pl-col-fit pl-num text-[12.5px] text-[color:var(--pl-muted)]">
                        {day(l.created_at)}
                      </td>
                      <td className="pl-col-act pr-5 sm:pr-8">
                        <span className="-mr-1.5 flex flex-nowrap items-center justify-end gap-1.5">
                          {l.converted_company_id ? (
                            company ? (
                              <Link
                                href={`/admin/platform/companies/${company.id}`}
                                className="pl-link text-[12.5px] font-medium"
                              >
                                {company.name}
                              </Link>
                            ) : (
                              <span className="pl-micro">Company removed</span>
                            )
                          ) : (
                            <Link href={convertHref(l)} className="pl-btn pl-btn-quiet">
                              Convert
                            </Link>
                          )}

                          <button
                            type="button"
                            className="pl-btn pl-btn-quiet"
                            onClick={() => {
                              setNoteFor(noteFor === l.id ? null : l.id);
                              setNoteDraft(l.notes ?? '');
                              setError(null); setNote(null);
                            }}
                          >
                            {l.notes ? 'Edit note' : 'Add note'}
                          </button>

                          {confirming === l.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => remove(l)}
                                disabled={isBusy}
                                className={`pl-btn pl-btn-danger pl-btn-sm ${isBusy ? 'pl-busy' : ''}`}
                              >
                                {isBusy ? 'Deleting' : 'Delete for good'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirming(null)}
                                className="pl-btn pl-btn-quiet"
                              >
                                Keep
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => { setConfirming(l.id); setError(null); setNote(null); }}
                              aria-label={`Delete the lead from ${l.name}`}
                              className="pl-btn pl-btn-quiet pl-btn-quiet-alert"
                            >
                              Delete
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>

                    {noteFor === l.id ? (
                      <tr>
                        {/* pl-open sits on the cell, not the row: a transform on
                            a <tr> is unreliable across table layout engines. */}
                        <td colSpan={7} className="pl-open bg-[color:var(--pl-sunk)] px-5 py-3 sm:px-8">
                          <label className="pl-field-label" htmlFor={`note-${l.id}`}>Note</label>
                          <textarea
                            id={`note-${l.id}`}
                            className="pl-field mt-1 h-20 resize-y"
                            value={noteDraft}
                            maxLength={4000}
                            placeholder="What was said, when to call back."
                            onChange={(e) => setNoteDraft(e.target.value)}
                          />
                          <span className="mt-2 flex items-center gap-2">
                            <button
                              type="button"
                              className={`pl-btn pl-btn-sm ${isBusy ? 'pl-busy' : ''}`}
                              disabled={isBusy}
                              onClick={() => saveNote(l)}
                            >
                              {isBusy ? 'Saving' : 'Save note'}
                            </button>
                            <button
                              type="button"
                              className="pl-btn pl-btn-quiet"
                              onClick={() => setNoteFor(null)}
                            >
                              Cancel
                            </button>
                          </span>
                        </td>
                      </tr>
                    ) : l.notes ? (
                      <tr>
                        <td colSpan={7} className="px-5 pb-3.5 pt-0 sm:px-8">
                          {/* A quotation under its row, not a filled band: eight
                              beige stripes down the table would read as eight
                              more objects rather than eight footnotes. */}
                          <span className="pl-meta block border-l-2 border-[color:var(--pl-line)] pl-3 leading-relaxed">
                            {l.notes}
                          </span>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}

        {/*
          Below lg the same rows are read DOWN. A seven-column table on a 390px
          screen puts the status control and Convert off the right edge, where
          the one thing you came to do is the one thing you cannot reach.
        */}
        {rows.length > 0 && (
          <ul className="border-t border-[color:var(--pl-line)] lg:hidden">
            {filtered.length === 0 ? (
              <li className="px-5 py-10">
                <p className="pl-lead">Nothing matches these filters.</p>
                <button
                  type="button"
                  className="pl-btn pl-btn-ghost mt-3"
                  onClick={() => { setQ(''); setStatusFilter('open'); }}
                >
                  Clear filters
                </button>
              </li>
            ) : filtered.map((l) => {
              const company = l.converted_company_id
                ? companies[l.converted_company_id] ?? null
                : null;
              const isBusy = busy === l.id;
              return (
                <li key={l.id} className="border-b border-[color:var(--pl-line-soft)] px-5 py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="text-[14.5px] font-semibold">{l.name}</p>
                    <p className="pl-num pl-micro">{day(l.created_at)}</p>
                  </div>
                  {(l.company_name || l.city) && (
                    <p className="pl-meta mt-0.5">
                      {[l.company_name, l.city].filter(Boolean).join(', ')}
                    </p>
                  )}

                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <a href={`tel:${l.phone}`} className="pl-num pl-link text-[15px] font-semibold">
                      {l.phone}
                    </a>
                    <CopyButton value={l.phone} label="Copy" className="pl-btn pl-btn-quiet" />
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <select
                      value={l.status}
                      disabled={isBusy}
                      aria-label={`Status of ${l.name}`}
                      onChange={(e) => {
                        const next = e.target.value as SaasLeadStatus;
                        patch(l, { status: next }, `${l.name} to ${STATUS_LABEL[next]}.`);
                      }}
                      className="pl-field pl-field-sm w-auto py-1"
                    >
                      {SAAS_LEAD_STATUSES.map((st) => (
                        <option key={st} value={st}>{STATUS_LABEL[st]}</option>
                      ))}
                    </select>

                    {l.converted_company_id ? (
                      company ? (
                        <Link
                          href={`/admin/platform/companies/${company.id}`}
                          className="pl-link text-[12.5px] font-medium"
                        >
                          {company.name}
                        </Link>
                      ) : (
                        <span className="pl-micro">Company removed</span>
                      )
                    ) : (
                      <Link href={convertHref(l)} className="pl-btn pl-btn-quiet">Convert</Link>
                    )}

                    <button
                      type="button"
                      className="pl-btn pl-btn-quiet"
                      onClick={() => {
                        setNoteFor(noteFor === l.id ? null : l.id);
                        setNoteDraft(l.notes ?? '');
                        setError(null); setNote(null);
                      }}
                    >
                      {l.notes ? 'Edit note' : 'Add note'}
                    </button>

                    {confirming === l.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => remove(l)}
                          disabled={isBusy}
                          className={`pl-btn pl-btn-danger pl-btn-sm ${isBusy ? 'pl-busy' : ''}`}
                        >
                          {isBusy ? 'Deleting' : 'Delete for good'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirming(null)}
                          className="pl-btn pl-btn-quiet"
                        >
                          Keep
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setConfirming(l.id); setError(null); setNote(null); }}
                        aria-label={`Delete the lead from ${l.name}`}
                        className="pl-btn pl-btn-quiet pl-btn-quiet-alert ml-auto"
                      >
                        Delete
                      </button>
                    )}
                  </div>

                  {noteFor === l.id ? (
                    <div className="pl-open mt-3">
                      <label className="pl-field-label" htmlFor={`m-note-${l.id}`}>Note</label>
                      <textarea
                        id={`m-note-${l.id}`}
                        className="pl-field mt-1 h-20 resize-y"
                        value={noteDraft}
                        maxLength={4000}
                        placeholder="What was said, when to call back."
                        onChange={(e) => setNoteDraft(e.target.value)}
                      />
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          className={`pl-btn pl-btn-sm ${isBusy ? 'pl-busy' : ''}`}
                          disabled={isBusy}
                          onClick={() => saveNote(l)}
                        >
                          {isBusy ? 'Saving' : 'Save note'}
                        </button>
                        <button
                          type="button"
                          className="pl-btn pl-btn-quiet"
                          onClick={() => setNoteFor(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : l.notes ? (
                    <p className="pl-meta mt-3 border-l-2 border-[color:var(--pl-line)] pl-3 leading-relaxed">
                      {l.notes}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {truncated && (
        <p className="pl-micro shrink-0 border-t border-[color:var(--pl-line-soft)] px-5 py-2 sm:px-8">
          Showing the most recent {rows.length}.
        </p>
      )}
    </div>
  );
}

/**
 * The prefill the create-company flow reads. `lead` is the only field it must
 * trust — the create page re-reads the row server-side by that id; the rest is
 * convenience so the form is already filled in when the page paints.
 *
 * The email is optional on the marketing form, so it may be absent — the
 * create page falls back to an empty field and the super admin types it.
 */
function convertHref(lead: SaasLeadRow) {
  const p = new URLSearchParams({ lead: lead.id });
  const name = lead.company_name?.trim() || lead.name.trim();
  if (name) p.set('name', name);
  if (lead.name.trim()) p.set('owner_name', lead.name.trim());
  if (lead.email?.trim()) p.set('email', lead.email.trim());
  if (lead.phone) p.set('phone', lead.phone);
  if (lead.city) p.set('city', lead.city);
  return `/admin/platform/companies/new?${p.toString()}`;
}

function Th({
  children, sortKey, sort, onSort, className = '',
}: {
  children: React.ReactNode;
  sortKey?: SortKey;
  sort?: { key: SortKey; dir: 'asc' | 'desc' };
  onSort?: (k: SortKey) => void;
  className?: string;
}) {
  const active = Boolean(sortKey && sort?.key === sortKey);
  return (
    <th
      scope="col"
      aria-sort={sortKey ? (active && sort ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
      className={className}
    >
      {sortKey && onSort ? (
        <button
          type="button"
          onClick={() => onSort(sortKey)}
          data-active={active || undefined}
          className="pl-sort"
        >
          {children}
          {active && sort && (
            <span aria-hidden className="text-[8px] leading-none">
              {sort.dir === 'asc' ? '▲' : '▼'}
            </span>
          )}
        </button>
      ) : (
        children
      )}
    </th>
  );
}
