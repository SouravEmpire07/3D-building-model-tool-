'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Enquiry } from '@/types/db';

const KIND_LABEL: Record<string, string> = {
  callback: 'Callback', site_visit: 'Site visit', unit_enquiry: 'Unit enquiry',
};

interface Props {
  enquiries: Enquiry[];
  /** id → name, for the projects this session is allowed to see. */
  projectName: Record<string, string>;
  /** unit id → identifier (e.g. C4-0301) for the units these enquiries name. */
  unitName: Record<string, string>;
}

/**
 * The lead list, with the one action it was missing: removal.
 *
 * Deleting goes through /api/admin/enquiries/[id] rather than the browser
 * client, because `enquiries` has no DELETE policy — a supabase-js delete from
 * here would report success and change nothing. Two steps, like every other
 * destructive control in the admin.
 */
export default function EnquiryList({ enquiries, projectName, unitName }: Props) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function remove(e: Enquiry) {
    setBusy(e.id); setError(null); setNote(null);
    const res = await fetch(`/api/admin/enquiries/${e.id}`, { method: 'DELETE' });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { setError(body.error ?? 'Could not remove that enquiry.'); return; }
    setConfirming(null);
    setNote(`${e.name}'s enquiry was removed.`);
    router.refresh();
  }

  return (
    <>
      {(error || note) && (
        <p
          role="status"
          className={`mt-4 rounded-md px-3 py-2 text-[13px] font-medium ${
            error
              ? 'bg-[#fdecec] text-[color:var(--color-booked)]'
              : 'bg-[color:var(--color-accent-bg)] text-[color:var(--color-accent)]'
          }`}
        >
          {error ?? note}
        </p>
      )}

      <ul className="mt-6 flex flex-col gap-2">
        {enquiries.map((e) => {
          const project = e.project_id ? projectName[e.project_id] : null;
          return (
            <li key={e.id} className="panel flex flex-wrap items-center gap-x-4 gap-y-1.5 p-3.5">
              <span className="text-[14.5px] font-semibold">{e.name}</span>
              <a href={`tel:${e.phone}`} className="mono text-[13px] text-[color:var(--color-accent)]">
                {e.phone}
              </a>
              <span className="mono rounded bg-[color:var(--color-paper-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-muted)]">
                {KIND_LABEL[e.kind] ?? e.kind}
              </span>
              <span className="text-[12.5px] text-[color:var(--color-muted)]">
                {/* A deleted project leaves its enquiries behind with a null
                    project_id — say that, rather than printing an empty cell. */}
                {project ?? (e.project_id ? 'Project removed' : 'No project')}
                {e.unit_id && (
                  <> · <span className="mono">{unitName[e.unit_id] ?? 'Unit removed'}</span></>
                )}
              </span>

              <span className="mono ml-auto text-[11.5px] text-[color:var(--color-faint)]">
                {new Date(e.created_at).toLocaleDateString('en-IN', {
                  day: 'numeric', month: 'short', year: 'numeric',
                })}
              </span>

              {confirming === e.id ? (
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => remove(e)}
                    disabled={busy === e.id}
                    className="rounded border border-[color:var(--color-booked)] px-2 py-0.5 text-[12px] font-medium text-[color:var(--color-booked)] disabled:opacity-50"
                  >
                    {busy === e.id ? 'Removing…' : 'Remove for good'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(null)}
                    className="text-[12px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]"
                  >
                    Keep
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => { setConfirming(e.id); setError(null); setNote(null); }}
                  aria-label={`Remove the enquiry from ${e.name}`}
                  className="text-[12px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--color-booked)]"
                >
                  Remove
                </button>
              )}

              {e.note && (
                <p className="basis-full text-[12.5px] text-[color:var(--color-muted)]">{e.note}</p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
