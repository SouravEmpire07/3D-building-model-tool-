'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';

/**
 * The super admin's own navigation.
 *
 * It is short on purpose. A super admin has exactly two places to be — the
 * ledger of clients, and the enquiries that become clients. Projects,
 * Landmarks, Team and Company belong to a tenant and were never his.
 *
 * No counts hang off the labels: a number beside a nav item is decoration in
 * the place where information should be, and both numbers are already the
 * first thing on the page it leads to.
 *
 * ── the collapsed rail ──────────────────────────────────────────────────────
 * The open/shut choice is carried by a COOKIE that the (platform) layout reads
 * on the server, not by localStorage. The layout is already force-dynamic, so
 * the cookie costs nothing, and the first HTML the browser receives is already
 * the right width — there is no pre-hydration script to write and no frame in
 * which the rail is open before snapping shut. localStorage cannot do that: it
 * is unreadable until JS runs, which is precisely when the flash happens.
 *
 * The toggle writes the cookie itself (a UI preference, so it is deliberately
 * not httpOnly) and flips local state in the same click, so the rail moves
 * immediately rather than waiting for a round trip.
 */

/** A UI preference, readable by the layout on the next request. */
const RAIL_COOKIE = 'bsft_rail';
const RAIL_MAX_AGE = 60 * 60 * 24 * 365;

type Props = {
  email: string;
  /** Set while platform staff are working inside a company. */
  acting: { name: string; host: string } | null;
  /** The stored rail preference, resolved on the server. */
  initialCollapsed: boolean;
};

const ITEMS = [
  {
    href: '/admin/platform',
    label: 'Companies',
    /** Manage and Create live under Companies; the ledger stays lit inside them. */
    owns: (p: string) => p === '/admin/platform' || p.startsWith('/admin/platform/companies'),
    icon: <BuildingsIcon />,
  },
  {
    href: '/admin/platform/enquiries',
    label: 'BookSFT leads',
    owns: (p: string) => p.startsWith('/admin/platform/enquiries'),
    icon: <InboxIcon />,
  },
];

export default function PlatformNav({ email, acting, initialCollapsed }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [stored, setStored] = useState(initialCollapsed);
  const drawerId = useId();
  const railNavId = useId();

  /**
   * A borrowed identity is the one thing on this surface that must never be
   * hidden — it is the whole reason the console was rebuilt. So while staff are
   * inside a company the rail stays open and the toggle is not offered; the
   * stored preference is untouched and comes back the moment they leave.
   */
  const collapsed = stored && !acting;

  // Navigating closes the drawer. Without this it stays open over the page it
  // just opened, and on a phone that IS the whole screen.
  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  function toggleRail() {
    const next = !stored;
    setStored(next);
    document.cookie =
      `${RAIL_COOKIE}=${next ? 'shut' : 'open'}; path=/; max-age=${RAIL_MAX_AGE}; samesite=lax`;
  }

  async function exitCompany() {
    setLeaving(true);
    await fetch('/api/admin/act-as', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ companyId: null }),
    }).catch(() => undefined);
    setLeaving(false);
    router.refresh();
  }

  // Navigation only. Creating a company is the Companies page's own primary
  // action and lives in its header, where a page's one act belongs — a rail
  // that carries both is a rail competing with the page it frames.
  //
  // The label is always in the DOM. Collapsed it is visually hidden and the
  // icon takes its place, so the accessible name and aria-current never change
  // — a screen reader hears the same rail either way.
  const links = (shut: boolean) => (
    <div className="flex flex-col gap-0.5">
      {ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.owns(pathname) ? 'page' : undefined}
          title={shut ? item.label : undefined}
          className="pl-nav-item"
        >
          {shut && item.icon}
          <span className={shut ? 'sr-only' : undefined}>{item.label}</span>
        </Link>
      ))}
    </div>
  );

  /**
   * The borrowed scope, spelled out. Staff can be inside a company and still be
   * looking at this console, and the two must never be confused — that
   * confusion is the whole reason this surface was rebuilt.
   */
  const actingStrip = acting && (
    <div className="mx-3 mb-3 border-t border-[color:var(--pl-line)] pt-3">
      <p className="pl-micro">Working inside</p>
      <p className="mt-0.5 truncate text-[13.5px] font-semibold" title={acting.name}>{acting.name}</p>
      <p className="pl-num pl-micro mt-0.5 truncate" title={acting.host}>{acting.host}</p>
      <button
        type="button"
        onClick={exitCompany}
        disabled={leaving}
        className={`pl-btn pl-btn-quiet -ml-1.5 mt-1 ${leaving ? 'pl-busy' : ''}`}
      >
        {leaving ? 'Leaving' : 'Leave company'}
      </button>
    </div>
  );

  async function signOut() {
    setSigningOut(true);
    await createBrowserClient().auth.signOut();
    router.push('/admin/login');
    router.refresh();
  }

  const identity = (shut: boolean) => (
    <div
      className={`border-t border-[color:var(--pl-line-soft)] py-3 ${
        shut ? 'flex justify-center px-2' : 'px-3'
      }`}
    >
      {shut ? (
        // The address is not truncatable to anything useful at 60px, so it is
        // dropped rather than shown as three characters and an ellipsis. The
        // one thing that has to stay reachable is the way out.
        <button
          type="button"
          disabled={signingOut}
          onClick={signOut}
          aria-label="Sign out"
          title={`Sign out — ${email}`}
          className="pl-icon-btn"
        >
          <SignOutIcon />
        </button>
      ) : (
        <>
          <p className="pl-num pl-micro truncate" title={email}>{email}</p>
          <button
            type="button"
            disabled={signingOut}
            onClick={signOut}
            className={`pl-btn pl-btn-quiet -ml-1.5 mt-0.5 ${signingOut ? 'pl-busy' : ''}`}
          >
            {signingOut ? 'Signing out' : 'Sign out'}
          </button>
        </>
      )}
    </div>
  );

  return (
    <>
      {/* ── md and up: the rail ─────────────────────────────────────────── */}
      <aside
        data-collapsed={collapsed || undefined}
        className="pl-rail hidden shrink-0 flex-col overflow-hidden border-r border-[color:var(--pl-line-soft)] md:flex"
      >
        {/*
          Collapsed there is no "right" to sit at, so the pair stacks and
          centres rather than cropping the wordmark: the mark keeps its place
          first, the toggle sits under it, and nothing is cut in half.
        */}
        <div
          className={`flex px-4 py-5 ${
            collapsed
              ? 'flex-col items-center gap-3 px-2'
              : 'items-start justify-between gap-2'
          }`}
        >
          <Wordmark markOnly={collapsed} />
          {!acting && (
            <button
              type="button"
              onClick={toggleRail}
              aria-expanded={!collapsed}
              aria-controls={railNavId}
              aria-label={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
              title={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
              // Expanded, the button's own padding is cancelled so the glyph —
              // not its hit area — lands on the rail's right margin. Collapsed
              // there is no right margin to sit on and it simply centres.
              className={`pl-icon-btn ${collapsed ? '' : '-mr-1.5 mt-px'}`}
            >
              <Chevron pointing={collapsed ? 'right' : 'left'} />
            </button>
          )}
        </div>

        <nav
          id={railNavId}
          className={`flex min-h-0 flex-1 flex-col overflow-y-auto ${collapsed ? 'px-2.5' : 'px-3'}`}
        >
          {links(collapsed)}
        </nav>
        {!collapsed && actingStrip}
        {identity(collapsed)}
      </aside>

      {/* ── below md: a top bar, and the same nav in a drawer ───────────── */}
      <header className="flex shrink-0 items-center gap-3 border-b border-[color:var(--pl-line-soft)] px-4 py-3 md:hidden">
        <div className="min-w-0 flex-1"><Wordmark compact /></div>
        {acting && (
          <span className="pl-micro max-w-[38%] truncate" title={`Working inside ${acting.name}`}>
            in {acting.name}
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={drawerId}
          className="pl-btn pl-btn-ghost pl-btn-sm shrink-0"
        >
          Menu
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label="Close the menu"
            onClick={() => setOpen(false)}
            className="absolute inset-0 h-full w-full bg-[rgba(36,36,36,0.32)]"
          />
          <div
            id={drawerId}
            // No .pl-shell here: the drawer is a DOM descendant of the shell,
            // so it already inherits every --pl-* token and color-scheme.
            className="absolute inset-y-0 left-0 flex w-[264px] max-w-[86vw] flex-col border-r border-[color:var(--pl-line)] bg-[color:var(--pl-ground)]"
          >
            <div className="flex items-start justify-between gap-2 px-4 py-5">
              <Wordmark />
              <button type="button" onClick={() => setOpen(false)} className="pl-btn pl-btn-quiet -mr-1.5">
                Close
              </button>
            </div>
            {/* The drawer is never collapsed: it is already the compact form. */}
            <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3">{links(false)}</nav>
            {actingStrip}
            {identity(false)}
          </div>
        </div>
      )}
    </>
  );
}

/**
 * The identity block, and the answer to "which building am I in" before
 * anything else is read.
 *
 * The mark itself does not exist yet, so `.pl-mark` holds its slot at the size
 * and spacing the real one will take — an empty dashed square, unmistakably a
 * placeholder rather than a mark somebody designed. The wordmark beside it is
 * set in the brand sans, as the guidelines require ("Logo with Sans").
 *
 * `markOnly` is the collapsed rail: the slot survives at full size and the
 * words step aside, which is the one degradation that does not amount to
 * cropping a logo nobody has drawn yet.
 */
function Wordmark({ compact = false, markOnly = false }: { compact?: boolean; markOnly?: boolean }) {
  if (markOnly) {
    return (
      <>
        <span aria-hidden className="pl-mark" title="Logo to come" />
        <span className="sr-only">Xplore SFT platform console</span>
      </>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span aria-hidden className="pl-mark" title="Logo to come" />
      <span className="min-w-0">
        <span className="pl-wordmark block truncate">Xplore SFT</span>
        {!compact && <span className="pl-micro block">Platform console</span>}
      </span>
    </div>
  );
}

/* ── glyphs ───────────────────────────────────────────────────────────────
 * Only the collapsed rail uses these. An icon beside a label it repeats is
 * decoration; an icon standing IN for a label that has no room is information,
 * and the label itself stays in the DOM for the accessibility tree either way.
 */

function Chevron({ pointing }: { pointing: 'left' | 'right' }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="16" height="16" fill="none"
         stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {pointing === 'left' ? <path d="M14.5 5 8 12l6.5 7" /> : <path d="M9.5 5 16 12l-6.5 7" />}
    </svg>
  );
}

function BuildingsIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="17" height="17" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 20V9.5l6-3.5V20" />
      <path d="M9 20V4l11 3.2V20" />
      <path d="M2 20h20" />
      <path d="M13 11h3M13 15h3" />
    </svg>
  );
}

function InboxIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="17" height="17" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 13h-5l-1.5 2.5h-5L8 13H3" />
      <path d="M6.2 4.8h11.6L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="17" height="17" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.5 21H5.5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 16.5 4.5-4.5L16 7.5" />
      <path d="M20.5 12H9.5" />
    </svg>
  );
}
