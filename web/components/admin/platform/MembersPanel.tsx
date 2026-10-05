'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Message } from '@/components/admin/platform/bits';
import { LIMIT_TONE, limitState, usage } from '@/components/admin/platform/record';

export type MemberLite = {
  id: string;
  email: string;
  full_name: string | null;
  is_owner: boolean;
  is_active: boolean;
  must_change_password: boolean;
};

interface Props {
  companyId: string;
  members: MemberLite[];
  /** null is unlimited. Counts ACTIVE members only. */
  maxMembers: number | null;
}

/**
 * Platform-staff view of one company's people: who they are, who runs the
 * company, and who is switched off. The member limit counts the ACTIVE ones,
 * so it is shown against that number and not the row count.
 *
 * Owner and Inactive are words beside a name, not chips: in a list of five
 * people a border around each label is five borders carrying no information
 * the word did not already carry.
 *
 * There is no invite form here: people are added by the company's own owner
 * from their Team page, which hands out the temporary password (the app sends
 * no email, so an account is only usable once someone reads a password to its
 * owner). Staff can do the same by entering the company.
 */
export default function MembersPanel({ companyId, members, maxMembers }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function patch(
    memberId: string, change: { isActive?: boolean; isOwner?: boolean }, said: string,
  ) {
    setBusy(memberId); setError(null); setNotice(null);
    const res = await fetch(`/api/admin/companies/${companyId}/members`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId, ...change }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { setError(body.error ?? 'Could not update that member.'); return; }
    setNotice(said);
    router.refresh();
  }

  const active = members.filter((m) => m.is_active).length;
  const owners = members.filter((m) => m.is_owner && m.is_active).length;
  const state = limitState(active, maxMembers);

  return (
    <div className="flex flex-col gap-3">
      <p className="pl-meta">
        <span className={state === 'over' || state === 'at' ? LIMIT_TONE[state] : ''}>
          <span className="pl-num">{usage(active, maxMembers)}</span> active
        </span>
        {owners > 0 && `, ${owners} ${owners === 1 ? 'owner' : 'owners'}`}
      </p>

      {state === 'at' && (
        <p className="text-[12.5px] font-medium">At the member limit — raise it to let them add.</p>
      )}
      {state === 'over' && (
        <p className="pl-alert-t text-[12.5px] font-medium">
          Over the member limit — they cannot add anyone.
        </p>
      )}

      {members.length === 0 ? (
        <p className="text-[13.5px] font-semibold">Nobody here — not even an owner.</p>
      ) : (
        <ul className="border-t border-[color:var(--pl-line-soft)]">
          {members.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[color:var(--pl-line-soft)] py-3"
            >
              <div className="min-w-0 flex-1 basis-48">
                {/* Most members have no full_name, so the email is the name.
                    Printing it on both lines said the same thing twice. */}
                <p className={`break-all text-[13.5px] font-semibold ${m.full_name ? '' : 'pl-num'} ${
                  m.is_active ? '' : 'text-[color:var(--pl-faint)]'
                }`}>
                  {m.full_name ?? m.email}
                  {m.is_owner && <span className="pl-meta font-normal"> owner</span>}
                  {!m.is_active && <span className="pl-meta font-normal"> inactive</span>}
                </p>
                {m.full_name && (
                  <p className="pl-num break-all text-[12px] text-[color:var(--pl-muted)]">
                    {m.email}
                  </p>
                )}
                {m.must_change_password && (
                  <p className="pl-micro">Must set a password at sign-in</p>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button" className="pl-btn pl-btn-quiet" disabled={busy === m.id}
                  onClick={() => patch(m.id, { isOwner: !m.is_owner },
                    `${m.email} is ${m.is_owner ? 'no longer an owner' : 'now an owner'}.`)}
                >
                  {m.is_owner ? 'Remove owner' : 'Make owner'}
                </button>
                <button
                  type="button"
                  className={`pl-btn pl-btn-quiet ${busy === m.id ? 'pl-busy' : ''}`}
                  disabled={busy === m.id}
                  onClick={() => patch(m.id, { isActive: !m.is_active },
                    `${m.email} was ${m.is_active ? 'deactivated' : 'reactivated'}.`)}
                >
                  {m.is_active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {notice && <Message tone="ok">{notice}</Message>}
      {error && <Message tone="bad">{error}</Message>}
    </div>
  );
}
