'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import SignOutButton from '@/components/admin/SignOutButton';

export type NavItem = { href: string; label: string };

/**
 * The rail's open/shut preference. A UI preference and nothing else, so it is
 * deliberately not httpOnly and the toggle writes it from the client. The name
 * is distinct from the console's `bsft_rail`: the two shells are two different
 * tools and a super admin who shuts one has not asked to shut the other.
 */
const RAIL_COOKIE = 'bsft_ca_rail';
const RAIL_MAX_AGE = 60 * 60 * 24 * 365;

type Props = {
  items: NavItem[];
  /** The company name — or "BookSFT" for staff who are not inside one. */
  scopeName: string;
  /** One short line under it, only where the name alone is not the whole story. */
  scopeNote: string | null;
  email: string;
  roleLabel: string;
  /** Platform staff inside someone else's company: the rail head inverts. */
  acting?: boolean;
  /** The stored rail preference, resolved on the server. */
  initialCollapsed: boolean;
};

/**
 * The company admin's navigation, at every width.
 *
 * Below md there is no room for a permanent rail — the sales desk works on a
 * phone — so it becomes a top bar plus an off-canvas drawer, and the collapse
 * control does not apply there: the drawer IS the collapsed state. From md up
 * it is the rail again, one viewport tall, because the shell does not scroll
 * (the page does, inside main) and the nav must not scroll away on a long
 * project page.
 *
 * The items are the COMPANY admin's, always. Nothing platform-level appears
 * here for anyone, including staff — the super admin is its own surface with
 * its own shell, and proxy.ts refuses /admin/platform from inside a company.
 *
 * ── the collapsed rail ──────────────────────────────────────────────────────
 * The open/shut choice is carried by a COOKIE the (dash) layout reads on the
 * server, not by localStorage. That layout is already force-dynamic, so the
 * read is free, and the first HTML the browser paints is already the right
 * width — which is the only way to have no flash. localStorage is unreadable
 * until hydration, which is precisely the frame the rail would be wrong in.
 *
 * The toggle writes the cookie itself and flips local state in the same click,
 * so the rail moves immediately rather than waiting for a round trip.
 */
export default function AdminNav({
  items, scopeName, scopeNote, email, roleLabel, acting = false, initialCollapsed,
}: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const drawerId = useId();
  const railNavId = useId();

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
    const next = !collapsed;
    setCollapsed(next);
    document.cookie =
      `${RAIL_COOKIE}=${next ? 'shut' : 'open'}; path=/; max-age=${RAIL_MAX_AGE}; samesite=lax`;
  }

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  /**
   * The label is ALWAYS in the DOM. Collapsed it is visually hidden and the
   * icon takes its place, so the accessible name and aria-current never change
   * — a screen reader hears the same rail either way.
   */
  const links = (shut: boolean) => (
    <div className="flex flex-col gap-0.5">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(item.href) ? 'page' : undefined}
          title={shut ? item.label : undefined}
          className="ca-nav-item"
        >
          {shut && (ICONS[item.href] ?? <DotIcon />)}
          <span className={shut ? 'sr-only' : undefined}>{item.label}</span>
        </Link>
      ))}
    </div>
  );

  /**
   * Which building you are in, before anything else is read. The mark slot is
   * the company logo's — nothing in the product can upload one yet — so it is
   * drawn as an obvious placeholder rather than a mark somebody designed.
   *
   * `markOnly` is the collapsed rail: the slot survives at full size and the
   * words step aside, which is the one degradation that is not cropping a logo.
   */
  const identityHead = (markOnly: boolean) => (
    markOnly ? (
      <>
        <span aria-hidden className="ca-mark" title="Logo to come" />
        <span className="sr-only">{scopeName}</span>
      </>
    ) : (
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden className="ca-mark" title="Logo to come" />
        <span className="min-w-0">
          <span className="ca-wordmark block truncate" title={scopeName}>{scopeName}</span>
          {scopeNote && (
            <span className="ca-micro ca-num block truncate" title={scopeNote}>{scopeNote}</span>
          )}
        </span>
      </div>
    )
  );

  const identityFoot = (shut: boolean) => (
    <div
      className={`border-t border-[color:var(--ca-line-soft)] py-3 ${
        shut ? 'flex justify-center px-2' : 'px-3'
      }`}
    >
      {shut ? (
        <SignOutButton collapsed email={email} />
      ) : (
        <>
          <p className="ca-num ca-micro truncate" title={email}>{email}</p>
          <div className="mt-0.5 flex items-center justify-between gap-2">
            <span className="ca-micro">{roleLabel}</span>
            <SignOutButton />
          </div>
        </>
      )}
    </div>
  );

  return (
    <>
      {/* ── md and up: the rail ─────────────────────────────────────────── */}
      <aside
        data-collapsed={collapsed || undefined}
        className="ca-rail hidden shrink-0 flex-col overflow-hidden border-r border-[color:var(--ca-line-soft)] md:flex"
      >
        {/*
          Collapsed there is no "right" for the toggle to sit at, so the pair
          stacks and centres rather than cropping the wordmark: the mark keeps
          its place first, the toggle sits under it, nothing is cut in half.
        */}
        <div
          data-acting={acting || undefined}
          className={`ca-head flex ${
            collapsed ? 'flex-col items-center gap-3 px-2 py-5' : 'items-start justify-between gap-2 px-4 py-5'
          }`}
        >
          {identityHead(collapsed)}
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
            className={`ca-icon-btn ${collapsed ? '' : '-mr-1.5 mt-px'}`}
          >
            <Chevron pointing={collapsed ? 'right' : 'left'} />
          </button>
        </div>

        <nav
          id={railNavId}
          className={`flex min-h-0 flex-1 flex-col overflow-y-auto ${collapsed ? 'px-2.5' : 'px-3'}`}
        >
          {links(collapsed)}
        </nav>
        {identityFoot(collapsed)}
      </aside>

      {/* ── below md: a top bar, and the same nav in a drawer ───────────── */}
      <header
        data-acting={acting || undefined}
        className="ca-head flex shrink-0 items-center gap-3 border-b border-[color:var(--ca-line-soft)] px-4 py-3 md:hidden"
      >
        <div className="min-w-0 flex-1">{identityHead(false)}</div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={drawerId}
          className={`ca-btn ${acting ? 'ca-btn-invert' : 'ca-btn-ghost'} ca-btn-sm shrink-0`}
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
            // No .ca-shell here: the drawer is a DOM descendant of the shell,
            // so it already inherits every --ca-* token and color-scheme.
            className="absolute inset-y-0 left-0 flex w-[264px] max-w-[86vw] flex-col border-r border-[color:var(--ca-line)] bg-[color:var(--ca-ground)]"
          >
            <div
              data-acting={acting || undefined}
              className="ca-head flex items-start justify-between gap-2 px-4 py-5"
            >
              {identityHead(false)}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="ca-quiet -mr-1.5"
              >
                Close
              </button>
            </div>
            {/* The drawer is never collapsed: it is already the compact form. */}
            <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3">{links(false)}</nav>
            {identityFoot(false)}
          </div>
        </div>
      )}
    </>
  );
}

/* ── glyphs ───────────────────────────────────────────────────────────────
 * Only the collapsed rail uses these. An icon beside a label it repeats is
 * decoration; an icon standing IN for a label that has no room is information,
 * and the label itself stays in the DOM for the accessibility tree either way.
 */

const ICONS: Record<string, ReactNode> = {
  '/admin/projects': <LayersIcon />,
  '/admin/landmarks': <PinIcon />,
  '/admin/enquiries': <InboxIcon />,
  '/admin/team': <PeopleIcon />,
  '/admin/company': <BuildingIcon />,
};

const G = {
  'aria-hidden': true as const,
  viewBox: '0 0 24 24',
  width: 17,
  height: 17,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

function Chevron({ pointing }: { pointing: 'left' | 'right' }) {
  return (
    <svg {...G} width={16} height={16} strokeWidth={1.8}>
      {pointing === 'left' ? <path d="M14.5 5 8 12l6.5 7" /> : <path d="M9.5 5 16 12l-6.5 7" />}
    </svg>
  );
}

function LayersIcon() {
  return (
    <svg {...G}>
      <path d="m12 3 8.5 4.5L12 12 3.5 7.5 12 3Z" />
      <path d="m3.5 12 8.5 4.5 8.5-4.5" />
      <path d="m3.5 16.5 8.5 4.5 8.5-4.5" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg {...G}>
      <path d="M19 10c0 5.2-7 11-7 11s-7-5.8-7-11a7 7 0 0 1 14 0Z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
}

function InboxIcon() {
  return (
    <svg {...G}>
      <path d="M21 13h-5l-1.5 2.5h-5L8 13H3" />
      <path d="M6.2 4.8h11.6L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z" />
    </svg>
  );
}

function PeopleIcon() {
  return (
    <svg {...G}>
      <circle cx="9.5" cy="8" r="3.2" />
      <path d="M3.5 20a6 6 0 0 1 12 0" />
      <path d="M16.5 5.4a3.2 3.2 0 0 1 0 5.2" />
      <path d="M18 14.6a6 6 0 0 1 3 5.4" />
    </svg>
  );
}

function BuildingIcon() {
  return (
    <svg {...G}>
      <path d="M4 20V5.5A1.5 1.5 0 0 1 5.5 4h8A1.5 1.5 0 0 1 15 5.5V20" />
      <path d="M15 9.5h3.5A1.5 1.5 0 0 1 20 11v9" />
      <path d="M3 20h18" />
      <path d="M7.5 8h4M7.5 12h4M7.5 16h4" />
    </svg>
  );
}

/** Fallback, so a nav item added without an icon still collapses to something. */
function DotIcon() {
  return <svg {...G}><circle cx="12" cy="12" r="3" /></svg>;
}
