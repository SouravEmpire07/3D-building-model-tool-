'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export interface CompanyLoss {
  projects: number;
  units: number;
  enquiries: number;
  members: number;
  landmarks: number;
}

interface Props {
  companyId: string;
  name: string;
  slug: string;
  counts: CompanyLoss;
}

/**
 * Deleting a whole tenant, for good — not the soft delete the lifecycle
 * performs. Platform staff only; the route re-checks that from the caller's
 * own member row, so this component is convenience, not security.
 *
 * Two things make it safe enough to leave on the page: it is closed until
 * asked for, and it names exactly what will be destroyed. "Delete company" is
 * otherwise an abstraction hiding three hundred units and a year of leads.
 */
export default function DangerZone({ companyId, name, slug, counts }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  async function remove() {
    setBusy(true); setError(null); setWarnings([]);
    const res = await fetch(`/api/admin/companies/${companyId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: typed.trim().toLowerCase() }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(body.error ?? 'Could not delete the company.'); return; }
    if (Array.isArray(body.authErrors) && body.authErrors.length) {
      // The tenant IS gone; these sign-ins just outlived it. Say so rather
      // than navigating away as if everything were clean.
      setWarnings(body.authErrors);
      return;
    }
    router.push('/admin/platform');
    router.refresh();
  }

  if (warnings.length) {
    return (
      <div>
        <p className="pl-h2">{name} was deleted</p>
        <p className="pl-lead mt-1">
          These sign-ins could not be removed. They reach nothing — delete them in Supabase Auth.
        </p>
        <ul className="pl-num mt-2.5 flex flex-col gap-1 text-[12px]">
          {warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
        <button
          type="button"
          className="pl-btn mt-4"
          onClick={() => { router.push('/admin/platform'); router.refresh(); }}
        >
          Back to companies
        </button>
      </div>
    );
  }

  if (!open) {
    // A real button in the one non-brand colour this surface owns. Destroying a
    // client is not a text link among text links, and its weight should say so
    // before it is clicked. It is OUTLINED; the solid red is the button inside
    // the confirmation that actually does it.
    return (
      <button type="button" onClick={() => setOpen(true)} className="pl-btn pl-btn-danger-ghost">
        Delete company
      </button>
    );
  }

  const lines = [
    `${counts.projects} project${counts.projects === 1 ? '' : 's'}`,
    `${counts.units} unit${counts.units === 1 ? '' : 's'}`,
    `${counts.enquiries} enquir${counts.enquiries === 1 ? 'y' : 'ies'}`,
    `${counts.landmarks} landmark${counts.landmarks === 1 ? '' : 's'}`,
  ];

  return (
    <div className="pl-well pl-open p-4">
      {/* The one place on this surface where prose is the point: a confirmation
          has to name what dies, and it has to name the alternative. */}
      <p className="pl-alert-t text-[13.5px] font-semibold">Delete {name}?</p>
      <p className="pl-lead mt-1.5">
        Destroys <b className="font-semibold text-[color:var(--pl-ink)]">{lines.join(', ')}</b> and
        every shape, price, document and file.{' '}
        {counts.members > 0 && (
          <>
            {counts.members} {counts.members === 1 ? 'person loses their' : 'people lose their'}{' '}
            sign-in.{' '}
          </>
        )}
        The subdomain <span className="pl-num">{slug}</span> becomes free. Not recoverable — to
        stop serving them and keep the data, suspend instead.
      </p>

      <label className="mt-3.5 flex flex-col gap-1.5" htmlFor="pl-delete-slug">
        <span className="pl-field-label">
          Type <span className="pl-num font-semibold text-[color:var(--pl-ink)]">{slug}</span> to confirm
        </span>
        <input
          id="pl-delete-slug"
          className="pl-field pl-num w-full sm:max-w-[260px]"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={slug}
          autoComplete="off"
          spellCheck={false}
          autoFocus
        />
      </label>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={`pl-btn pl-btn-danger ${busy ? 'pl-busy' : ''}`}
          disabled={busy || typed !== slug}
          onClick={remove}
        >
          {busy ? 'Deleting' : 'Delete permanently'}
        </button>
        <button
          type="button" className="pl-btn pl-btn-ghost"
          onClick={() => { setOpen(false); setTyped(''); setError(null); }}
        >
          Keep it
        </button>
      </div>

      {error && <p className="pl-alert-t mt-2.5 text-[12.5px] font-medium">{error}</p>}
    </div>
  );
}
