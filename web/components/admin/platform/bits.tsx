'use client';

import { useEffect, useRef, useState } from 'react';
import { EnterCompanyButton } from '@/components/admin/ActingCompanyBar';

/**
 * The small shared parts of the platform console: the copy affordances, the
 * one-line message, and the "enter this company" control.
 *
 * They live here rather than in each screen so the vocabulary really is one
 * vocabulary — the same copy button and the same message, whichever surface
 * you are on.
 */

/* ── copy ─────────────────────────────────────────────────────────────────
 * The console hands over passwords, URLs and phone numbers by voice or chat,
 * so copying is a first-class act rather than a nicety. Every copy button
 * confirms in place and reverts; a blocked clipboard says so instead of
 * silently doing nothing, because "did that work?" is the worst possible
 * state for a password you are about to read out.
 */
export function CopyButton({
  value, label = 'Copy', done = 'Copied', className = 'pl-btn pl-btn-quiet', title,
}: {
  value: string; label?: string; done?: string; className?: string; title?: string;
}) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      title={title}
      onClick={async () => {
        window.clearTimeout(timer.current);
        try {
          await navigator.clipboard.writeText(value);
          setState('done');
        } catch {
          setState('failed');
        }
        timer.current = window.setTimeout(() => setState('idle'), 2200);
      }}
      className={className}
    >
      {state === 'done' ? done : state === 'failed' ? 'Select it instead' : label}
    </button>
  );
}

export function CopyLink({ url }: { url: string }) {
  return (
    <span className="flex flex-wrap items-baseline gap-2">
      <a className="pl-num pl-link min-w-0 break-all text-[13px]" href={url} target="_blank" rel="noreferrer">
        {url}
      </a>
      <CopyButton value={url} />
    </span>
  );
}

/* ── messages ─────────────────────────────────────────────────────────────
 * One line of type, in the colour of its outcome — never a banner, never a
 * tinted box. A sentence that says what happened does not need a container
 * around it to be read.
 *
 * role=status, not alert: these follow an action the operator just took and
 * must not interrupt a screen reader mid-sentence.
 */
export function Message({ tone, children }: { tone: 'ok' | 'bad'; children: React.ReactNode }) {
  return (
    <p
      role="status"
      className={`pl-open max-w-[68ch] text-[12.5px] font-medium leading-relaxed ${
        tone === 'bad' ? 'pl-alert-t' : 'pl-act-t'
      }`}
    >
      {children}
    </p>
  );
}

/* ── entering a company ───────────────────────────────────────────────────
 * The shared EnterCompanyButton owns the act-as round trip, but its
 * "already inside" marker is painted in the TENANT palette. The current-company
 * case is therefore rendered here — as emerald type, the one live marker on
 * screen — and the shared control is used only for the case it styles through
 * className.
 */
export function EnterButton({
  companyId, current, label = 'Enter', className = 'pl-btn pl-btn-quiet',
}: {
  companyId: string; current: boolean; label?: string; className?: string;
}) {
  if (current) {
    return (
      <span
        className="pl-act-t text-[12.5px] font-semibold"
        title="You are working inside this company"
      >
        Inside now
      </span>
    );
  }
  return <EnterCompanyButton companyId={companyId} label={label} className={className} />;
}
