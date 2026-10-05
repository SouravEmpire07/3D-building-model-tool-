'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { SubscriptionStatus } from '@/types/db';
import { SUB_STATUS_LABEL } from '@/components/admin/platform/record';
import { Message } from '@/components/admin/platform/bits';

interface Props {
  companyId: string;
  name: string;
  /** null when the company has no subscription row yet. */
  status: string | null;
  graceDays: number;
}

const ORDER: SubscriptionStatus[] = ['active', 'suspended', 'deleted'];

/**
 * The lifecycle status, as its own control rather than a field inside the
 * record form — this is the one setting that darkens a live public site, and
 * it must be one deliberate act, never a side effect of saving something else.
 *
 * Every move is confirmed in place and spells out what the client will see,
 * because "Suspended" on its own does not tell you that a buyer following a
 * QR code tonight will find nothing.
 */
export default function StatusControl({ companyId, name, status, graceDays }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState<SubscriptionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function apply(next: SubscriptionStatus) {
    setBusy(true); setError(null);
    const res = await fetch(`/api/admin/companies/${companyId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(body.error ?? 'Could not change the status.'); return; }
    setPending(null);
    router.refresh();
  }

  const consequence: Record<SubscriptionStatus, string> = {
    active: status === 'deleted'
      ? `${name} is restored — the site comes back and the purge clock stops.`
      : `${name}'s site comes back up now.`,
    suspended: `${name}'s site goes dark now. Data untouched; soft-deletes in ${graceDays} days.`,
    deleted: `${name} is soft-deleted. Destroyed for good in 30 days, recoverable until then.`,
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        {/*
          The selected segment is coloured by its CONSEQUENCE, not by the fact
          that it is selected: Active is emerald because the site is live, and
          the two dark states are red because they are not. Emerald is safe
          here — there is exactly one of these on the screen and it names a
          subscription, so it cannot be read as a unit's availability.
        */}
        <div role="group" aria-label="Subscription status" className="pl-seg">
          {ORDER.map((value) => {
            const current = status === value;
            return (
              <button
                key={value}
                type="button"
                // The current option stays focusable rather than disabled: a
                // keyboard user must be able to tab across the whole group and
                // hear which one is set. Choosing it again is simply a no-op.
                disabled={busy}
                aria-pressed={current}
                onClick={() => { if (!current) { setPending(value); setError(null); } }}
                className={`pl-seg-item ${value === 'active' ? 'pl-seg-act' : 'pl-seg-alert'}`}
              >
                {SUB_STATUS_LABEL[value]}
              </button>
            );
          })}
        </div>
        {status === null && (
          <p className="pl-meta max-w-sm">No subscription row — picking a status creates one.</p>
        )}
      </div>

      {pending && (
        <div className="pl-well pl-open flex flex-col gap-2.5 p-3">
          <p className="text-[12.5px] leading-relaxed">{consequence[pending]}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={`pl-btn ${pending === 'active' ? '' : 'pl-btn-danger'} ${busy ? 'pl-busy' : ''}`}
              disabled={busy}
              onClick={() => apply(pending)}
            >
              {busy ? 'Saving' : `Set ${SUB_STATUS_LABEL[pending].toLowerCase()}`}
            </button>
            <button
              type="button" className="pl-btn pl-btn-ghost" disabled={busy}
              onClick={() => setPending(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <Message tone="bad">{error}</Message>}
    </div>
  );
}
