'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import type { Project } from '@/types/db';

/**
 * Deleting a project takes every building, floor, unit, shape, charge and
 * document with it (cascades). Its ENQUIRIES survive: enquiries.project_id is
 * ON DELETE SET NULL, deliberately — a lead is a person who called, and losing
 * them because a project was restructured would be the worse bug. The copy
 * below says so, so nobody deletes a project expecting the leads to go.
 *
 * Irreversible, so the confirmation is typed, not clicked — and it is a
 * company-owner act, which RLS enforces.
 */
export default function DeleteProject({ project }: { project: Project }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    // `.select()` returns the deleted row: RLS refuses a delete by matching ZERO rows with no error, and without
    // the row count that looked exactly like success.
    const { data, error: err } = await createBrowserClient()
      .from('projects').delete().eq('id', project.id).select('id');
    setBusy(false);
    if (err) { setError(err.message); return; }
    if (!data?.length) { setError('Not deleted — only the account owner can delete a project.'); return; }
    router.push('/admin/projects');
    router.refresh();
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-[12.5px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--ca-alert,#9c2b16)]"
      >
        Delete this project…
      </button>
    );
  }

  return (
    // #ef4444 is a LOCKED inventory colour (booked) and must never double as UI
    // chrome — a red border in it reads as a status. One restrained red.
    <div className="panel border-[color:var(--ca-alert,#9c2b16)] p-4">
      <p className="text-[14px] font-semibold">Delete {project.name}?</p>
      <p className="mt-1 text-[12.5px] text-[color:var(--color-muted)]">
        Every building, floor, unit, drawn shape and document in it goes too. Its enquiries
        are kept — they stay in the list with no project against them. This cannot be undone.
        Type <span className="mono font-semibold text-[color:var(--color-ink)]">{project.slug}</span> to confirm.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          aria-label={`Type ${project.slug} to confirm`}
          className="field mono w-full sm:w-56"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={project.slug}
          autoFocus
        />
        <button
          type="button"
          className="btn btn-danger"
          disabled={busy || typed !== project.slug}
          onClick={remove}
        >
          {busy ? 'Deleting…' : 'Delete permanently'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => { setOpen(false); setTyped(''); }}>
          Keep it
        </button>
      </div>
      {error && <p className="mt-2 text-[12.5px] font-medium text-[color:var(--ca-alert,#9c2b16)]">{error}</p>}
    </div>
  );
}
