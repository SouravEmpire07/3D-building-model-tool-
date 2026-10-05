'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CopyButton, Message } from '@/components/admin/platform/bits';

export type OwnerLite = {
  id: string;
  email: string;
  full_name: string | null;
  must_change_password: boolean;
};

interface Props {
  companyId: string;
  companyName: string;
  /**
   * Active owners, OLDEST FIRST. The first one is the account
   * /owner-password resets, so this order is not cosmetic.
   */
  owners: OwnerLite[];
  /** Where the owner signs in — half of the handover. */
  adminUrl: string;
  adminHost: string;
}

/**
 * The owner's account, and the only way back into it.
 *
 * The app sends NO email, so there is no recovery link and no "forgot
 * password": a locked-out owner is reset from here and told the new password
 * by whoever ran the reset. It is shown ONCE — the route returns it in that
 * one response and never stores it anywhere it can be read back — so this
 * screen treats it as something to be read aloud, not glanced at.
 */
export default function OwnerPanel({
  companyId, companyName, owners, adminUrl, adminHost,
}: Props) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const owner = owners[0] ?? null;

  async function reset() {
    setBusy(true); setError(null); setPassword(null);
    const res = await fetch(`/api/admin/companies/${companyId}/owner-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);

    // The route can fail AFTER the password was set (it says so, and returns
    // it anyway). Showing the error without the password would strand the
    // owner with a password nobody has read.
    const issued = typeof body.password === 'string' && body.password ? body.password : null;
    if (issued) { setConfirming(false); setPassword(issued); }
    if (!res.ok) setError(body.error ?? 'Could not reset the password.');
    if (issued) router.refresh();
  }

  if (!owner) {
    return (
      <div>
        <p className="pl-alert-t text-[13.5px] font-semibold">No active owner</p>
        <p className="pl-lead mt-1">
          Nobody can run {companyName}. Make one of the members below an owner.
        </p>
      </div>
    );
  }

  const handover = [
    `${companyName} — your admin`,
    `Admin: ${adminUrl}`,
    `Email: ${owner.email}`,
    password ? `Temporary password: ${password}` : '',
    'You will be asked to set your own password the first time you sign in.',
  ].filter(Boolean).join('\n');

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2.5">
        <div className="min-w-0">
          {/* Most owners have no full_name, in which case the email IS the name
              — printing it twice was the panel telling you nothing, twice. */}
          {owner.full_name ? (
            <>
              <p className="text-[14px] font-semibold">{owner.full_name}</p>
              <p className="pl-num mt-0.5 break-all text-[12.5px] text-[color:var(--pl-muted)]">
                {owner.email}
              </p>
            </>
          ) : (
            <p className="pl-num break-all text-[13.5px] font-semibold">{owner.email}</p>
          )}
          <p className="pl-micro mt-1 break-all">
            signs in at{' '}
            <a href={adminUrl} target="_blank" rel="noreferrer" className="pl-num pl-link">
              {adminHost}
            </a>
          </p>
          {owner.must_change_password && (
            <p className="pl-micro mt-1.5">Must replace their password at sign-in.</p>
          )}
        </div>
        {!confirming && !password && (
          <button type="button" className="pl-btn pl-btn-ghost" disabled={busy}
                  onClick={() => { setConfirming(true); setError(null); }}>
            Reset password
          </button>
        )}
      </div>

      {owners.length > 1 && (
        <p className="pl-micro">
          {owners.length} owners. A reset changes the password for {owner.email}.
        </p>
      )}

      {confirming && (
        <div className="pl-well pl-open flex flex-col gap-2.5 p-3">
          {/* Kept, because it is the decision point: the old password and every
              session of theirs die here, and nothing is emailed to soften it. */}
          <p className="text-[12.5px] leading-relaxed">
            New password for <span className="pl-num">{owner.email}</span>? Theirs stops working
            at once and their sessions end. Nothing is emailed — it is shown here once.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={`pl-btn pl-btn-danger ${busy ? 'pl-busy' : ''}`}
                    disabled={busy} onClick={reset}>
              {busy ? 'Resetting' : 'Reset password'}
            </button>
            <button type="button" className="pl-btn pl-btn-ghost" disabled={busy}
                    onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {password && (
        <div className="pl-well pl-open p-4">
          <p className="text-[12.5px] font-semibold">Read this out now — it is not shown again.</p>
          <p className="pl-num mt-2.5 break-all text-[19px] font-semibold tracking-[0.04em]">
            {password}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <CopyButton value={password} label="Copy password" className="pl-btn pl-btn-sm" />
            <CopyButton
              value={handover}
              label="Copy the whole message"
              className="pl-btn pl-btn-ghost pl-btn-sm"
            />
            <button type="button" className="pl-btn pl-btn-quiet" onClick={() => setPassword(null)}>
              Done
            </button>
          </div>
          <p className="pl-micro mt-2.5">They must replace it at first sign-in.</p>
        </div>
      )}

      {error && <Message tone="bad">{error}</Message>}
    </div>
  );
}
