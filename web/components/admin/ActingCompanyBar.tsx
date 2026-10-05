'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Scoped support access, seen from INSIDE the company admin.
 *
 * Platform staff reach a client's admin two ways — the acting cookie on the
 * platform host, or the tenant's own admin host — and from the moment they are
 * there the session IS that company's admin: the nav carries no platform item
 * (see the (dash) layout) and proxy.ts refuses every /admin/platform request.
 * So the only things left to get right here are that the borrowed identity is
 * impossible to miss, and that there is exactly one way out.
 *
 * ── why this is coal now, and not violet ────────────────────────────────────
 * It used to be #5b3fd6, on the reasoning that a hue outside the brand reads as
 * "not the tenant's tool talking". The brand is emerald and coal black on
 * ivory; a violet band is simply a colour nobody chose, and the founder ruled
 * out inventing hues for semantics.
 *
 * Coal is not a quieter substitute. Peripheral vision reads LUMINANCE, not hue,
 * and coal on ivory is the highest-contrast pair the palette has (14.96:1) —
 * while an inverted surface is the ONLY one of its kind anywhere in this
 * product, so it cannot be mistaken for ordinary chrome the way a coloured
 * strip can. Three coordinated signals carry it, all outside the scroll area,
 * on every page at every width: the band below, the frame around the viewport,
 * and the rail head (AdminNav's `data-acting`). The single emerald in it is the
 * frame's inner hairline — the brand signing the state, not colouring it.
 *
 * Deliberately none of the five locked status colours (one of those on the
 * chrome would read as inventory state), not the map's azure selection, and
 * deliberately not red — staff inside a client's admin is routine support, not
 * an incident.
 *
 * A company's own members never render any of this: every entry point below is
 * gated on `acting`/`isStaff` in the layout.
 */

/** Enter (id) or leave (null) a company. Resolves to an error message, or null on success. */
async function actAs(companyId: string | null): Promise<string | null> {
  const res = await fetch('/api/admin/act-as', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ companyId }),
  });
  if (res.ok) return null;
  const body = await res.json().catch(() => ({}));
  return body.error ?? 'Could not switch company.';
}

interface BarProps {
  /** The company whose admin this session is borrowing. */
  name: string;
  /** That company's public host, e.g. "nava.xploresft.com" — which client this is. */
  host: string;
  /** The operator's own address. Whose hands are on the controls, next to whose account it is. */
  email: string;
  /** Absolute URL of the platform admin, so the exit works from a tenant admin host too. */
  platformUrl: string;
}

/**
 * The one way back, and the only platform affordance the company admin ever
 * shows. It ALWAYS clears the cookie before navigating, even from the unscoped
 * bar where there is nominally nothing to clear: a cookie naming a company that
 * has since been deleted makes proxy.ts read "acting" while requireMember()
 * reads "no company", and a plain link to /admin/platform would then be bounced
 * straight back — a loop with no exit. Clearing first cannot loop.
 */
function LeaveButton({
  platformUrl, className, errorClass, label = 'Back to BookSFT',
}: { platformUrl: string; className: string; errorClass: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Clears the cookie server-side FIRST and only then navigates, so a failed
   * request leaves the session exactly as it was — visibly, with the error —
   * rather than dropping the operator on the platform with the cookie still
   * set. `busy` is never reset on the success path: the navigation is already
   * under way and a second click must not fire.
   */
  async function leave() {
    setBusy(true);
    setError(null);
    const err = await actAs(null);
    if (err) {
      setBusy(false);
      setError(err);
      return;
    }
    // Leaving a tenant admin host means leaving the ORIGIN too, which the
    // client router cannot do — hence the absolute URL and the split.
    const target = new URL(platformUrl);
    if (typeof window !== 'undefined' && target.origin !== window.location.origin) {
      window.location.assign(target.href);
      return;
    }
    router.replace(target.pathname);
    router.refresh();
  }

  return (
    <span className="flex shrink-0 items-center gap-2">
      {error && <span className={`text-[12px] font-semibold ${errorClass}`}>{error}</span>}
      <button type="button" onClick={leave} disabled={busy} className={className}>
        {busy ? 'Leaving' : label}
      </button>
    </span>
  );
}

/**
 * The support session's chrome: a frame around the viewport and a band above
 * the shell. Rendered once by the (dash) layout, outside the scroll area, so it
 * is on every page at every width and cannot scroll away.
 */
export default function ActingCompanyBar({ name, host, email, platformUrl }: BarProps) {
  return (
    <>
      {/*
        The peripheral signal: a coal frame with an emerald hairline inside it,
        around the whole viewport, for as long as the session is borrowed — the
        one thing that is legible without reading anything. Fixed and
        pointer-events-none, so it costs no layout and swallows no click, and it
        sits above the modals and the polygon editor on purpose: the session
        does not stop being borrowed because a dialog is open.
      */}
      <div aria-hidden className="ca-support-frame pointer-events-none fixed inset-0 z-[70]" />

      <div className="ca-support flex shrink-0 items-center gap-3 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-1 flex-col gap-y-0.5 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-2">
          <span className="ca-support-dim shrink-0 text-[12.5px]">Acting as</span>
          <span className="truncate text-[13.5px] font-semibold" title={name}>{name}</span>
          {/* The honest detail: which client, and who you are while you are
              inside it. Dropped below sm, where the frame and the name above
              already say enough and the width does not exist. */}
          <span className="ca-num ca-support-dim hidden min-w-0 truncate text-[12px] sm:inline">
            {host} · you are {email}
          </span>
        </div>

        <LeaveButton
          platformUrl={platformUrl}
          className="ca-btn ca-btn-invert ca-btn-sm"
          errorClass="ca-support-dim"
        />
      </div>
    </>
  );
}

interface UnscopedProps {
  /** Absolute URL of the platform admin. */
  platformUrl: string;
}

/**
 * Platform staff in the company shell WITHOUT a company session — they typed a
 * /admin/projects URL on the platform host, so these pages really are showing
 * every company at once. (A tenant's own admin host is no longer this case:
 * requireMember() scopes staff by host as well as by cookie, so that is a
 * genuine acting session and gets the acting treatment.)
 *
 * Quiet and neutral on purpose — nothing is being impersonated, so no frame and
 * no inversion — but it names the state and keeps the way back one click away.
 */
export function UnscopedStaffBar({ platformUrl }: UnscopedProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[color:var(--ca-line)] px-3 py-2 sm:px-4">
      <span className="min-w-0 flex-1 text-[12.5px] text-[color:var(--ca-muted)]">
        This session isn&rsquo;t scoped to a company &mdash; you&rsquo;re seeing every company.
      </span>
      <LeaveButton
        platformUrl={platformUrl}
        className="ca-btn ca-btn-ghost ca-btn-sm"
        errorClass="text-[color:var(--ca-alert)]"
      />
    </div>
  );
}

interface EnterProps {
  companyId: string;
  label?: string;
  className?: string;
}

/**
 * Enter a company, then land on its projects the way its owner would. Used by
 * the platform surface (the companies list, the company page, the create flow)
 * through `platform/bits.tsx`, which styles it with its own `.pl-*` classes and
 * renders the "already inside" case itself.
 */
export function EnterCompanyButton({ companyId, label = 'Enter', className = 'ca-btn' }: EnterProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enter() {
    setBusy(true); setError(null);
    const err = await actAs(companyId);
    if (err) { setBusy(false); setError(err); return; }
    // Not reset: the push below is the last thing this button does.
    router.push('/admin/projects');
    router.refresh();
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={enter} disabled={busy} className={className}>
        {busy ? 'Entering' : label}
      </button>
      {/* Rendered inside the platform console today, and usable from either
          shell: the console's own alert token if it is there, the same red
          literal if it is not. Never a locked status colour. */}
      {error && (
        <span className="text-[12px] font-semibold text-[color:var(--pl-alert,#9c2b16)]">{error}</span>
      )}
    </span>
  );
}
