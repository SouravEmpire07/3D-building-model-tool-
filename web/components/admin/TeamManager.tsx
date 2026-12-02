'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import type { Member, Project, ProjectMember, ProjectRole } from '@/types/db';

const ROLES: { value: ProjectRole; label: string; hint: string }[] = [
  { value: 'viewer', label: 'Viewer', hint: 'Sees everything; can change unit status only' },
  { value: 'editor', label: 'Editor', hint: 'Edits inventory, pricing and media' },
  { value: 'admin',  label: 'Admin',  hint: 'Everything in the project, including access' },
];

interface Props {
  canInvite: boolean;
  companyId: string | null;
  members: Member[];
  projects: Pick<Project, 'id' | 'name' | 'slug' | 'company_id'>[];
  access: ProjectMember[];
  selfId: string;
}

export default function TeamManager({ canInvite, companyId, members, projects, access, selfId }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** The one-time password of the account just created. The API returns it once and stores it nowhere. */
  const [handover, setHandover] = useState<{ email: string; password: string } | null>(null);
  /** `${projectId}:${memberId}` while that one grant is being written. */
  const [savingRole, setSavingRole] = useState<string | null>(null);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setNotice(null); setHandover(null);
    const res = await fetch('/api/admin/invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, fullName, companyId }),
    });
    setBusy(false);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setError(body.error ?? 'Could not invite.'); return; }
    setEmail(''); setFullName('');
    // The app sends no email, so the temporary password on screen is the ONLY way the invitee can get in.
    if (typeof body.password === 'string' && body.password) setHandover({ email, password: body.password });
    else setNotice(`${email} already has an account here — their access is switched on and their password is unchanged.`);
    router.refresh();
  }

  async function setRole(
    projectId: string, memberId: string, role: ProjectRole | 'none', who: string, where: string,
  ) {
    const db = createBrowserClient();
    setError(null); setNotice(null);
    setSavingRole(`${projectId}:${memberId}`);
    const res = role === 'none'
      ? await db.from('project_members').delete().eq('project_id', projectId).eq('member_id', memberId)
      : await db.from('project_members').upsert({ project_id: projectId, member_id: memberId, role });
    setSavingRole(null);
    if (res.error) { setError(res.error.message); return; }
    // Access changes are invisible from the row itself, so say what happened.
    setNotice(role === 'none'
      ? `${who} can no longer see ${where}.`
      : `${who} is now ${role === 'admin' ? 'an' : 'a'} ${role} on ${where}.`);
    router.refresh();
  }

  const roleOf = (projectId: string, memberId: string) =>
    access.find((a) => a.project_id === projectId && a.member_id === memberId)?.role ?? 'none';

  return (
    <div className="mt-7 flex flex-col gap-6">
      {canInvite && (
        <section className="panel p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold tracking-tight">Invite someone</h2>
          <p className="mt-0.5 text-[12.5px] text-[color:var(--color-muted)]">
            We send no email. You get a temporary password to pass on; they must change it at first sign-in.
          </p>
          <form onSubmit={invite} className="mt-4 flex flex-wrap items-end gap-2.5">
            <label className="flex w-full flex-col gap-1.5 sm:w-64">
              <span className="hd">
                Email<span aria-hidden className="ml-1 text-[color:var(--color-booked)]">*</span>
              </span>
              <input className="field" type="email" required value={email}
                     onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="flex w-full flex-col gap-1.5 sm:w-48">
              <span className="hd">Name</span>
              <input className="field" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </label>
            <button className="btn" type="submit" disabled={busy}>
              {busy ? 'Inviting…' : 'Invite'}
            </button>
          </form>
        </section>
      )}

      {handover && (
        <div role="status" className="rounded-md bg-[color:var(--color-accent-bg)] px-3 py-2.5 text-[13px] text-[color:var(--color-accent)]">
          <p className="font-medium">{handover.email} can now sign in with this temporary password:</p>
          <p className="mt-1.5 select-all font-mono text-[15px] font-semibold tracking-wide text-[color:var(--color-ink)]">
            {handover.password}
          </p>
          <p className="mt-1.5">
            Copy it now and pass it on — it is shown once and is not stored. They will be asked to choose their own
            password when they first sign in.
          </p>
          <button type="button" className="btn btn-ghost mt-2" onClick={() => setHandover(null)}>
            I have passed it on
          </button>
        </div>
      )}

      {notice && (
        <p role="status" className="rounded-md bg-[color:var(--color-accent-bg)] px-3 py-2 text-[13px] font-medium text-[color:var(--color-accent)]">
          {notice}
        </p>
      )}

      {error && (
        <p role="status" className="rounded-md bg-[#fdecec] px-3 py-2 text-[13px] font-medium text-[color:var(--color-booked)]">
          {error}
        </p>
      )}

      <section className="panel overflow-hidden">
        <div className="border-b border-[color:var(--color-line-soft)] p-4">
          <h2 className="text-[15px] font-semibold tracking-tight">Who has access</h2>
        </div>

        {projects.length === 0 ? (
          <div className="p-4">
            <p className="text-[13.5px] text-[color:var(--color-muted)]">
              No projects yet — create one and you can share it here.
            </p>
            <Link href="/admin/projects/new" className="btn mt-3">New project</Link>
          </div>
        ) : (
          <div className="flex flex-col">
            {projects.map((p) => (
              <div key={p.id} className="border-b border-[color:var(--color-line-soft)] p-4 last:border-b-0">
                <p className="text-[14px] font-semibold">{p.name}</p>
                <ul className="mt-2.5 flex flex-col gap-1.5">
                  {members
                    .filter((m) => m.company_id === p.company_id || m.company_id === null)
                    .map((m) => {
                      const role = roleOf(p.id, m.id);
                      const isOwner = m.is_owner && m.company_id === p.company_id;
                      const isStaff = m.company_id === null;
                      const who = m.full_name ?? m.email;
                      const saving = savingRole === `${p.id}:${m.id}`;
                      return (
                        // The control sits WITH the person, not flung to the far
                        // right of a 900px row where the two read as unrelated.
                        <li key={m.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="min-w-0 flex-1 basis-full sm:max-w-[22rem] sm:basis-auto">
                            <span className="text-[13px]">{who}</span>
                            {m.full_name && (
                              <span className="ml-2 text-[12px] text-[color:var(--color-muted)]">{m.email}</span>
                            )}
                            {m.id === selfId && (
                              <span className="mono ml-2 rounded bg-[color:var(--color-paper-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[color:var(--color-muted)]">
                                you
                              </span>
                            )}
                          </span>
                          {isOwner || isStaff ? (
                            <span className="mono text-[11.5px] font-semibold text-[color:var(--color-accent)]">
                              {isStaff ? 'platform staff' : 'owner — full access'}
                            </span>
                          ) : (
                            <>
                              <select
                                value={role}
                                disabled={saving}
                                aria-label={`${who}'s access to ${p.name}`}
                                onChange={(e) =>
                                  setRole(p.id, m.id, e.target.value as ProjectRole | 'none', who, p.name)}
                                className="rounded border border-[color:var(--color-line)] px-1.5 py-1 text-[12px] disabled:opacity-50"
                              >
                                <option value="none">No access</option>
                                {ROLES.map((r) => (
                                  <option key={r.value} value={r.value}>{r.label}</option>
                                ))}
                              </select>
                              {saving && (
                                <span className="text-[11.5px] text-[color:var(--color-muted)]">Saving…</span>
                              )}
                            </>
                          )}
                        </li>
                      );
                    })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold tracking-tight">What the roles mean</h2>
        <dl className="mt-3 flex flex-col gap-2">
          {ROLES.map((r) => (
            <div key={r.value} className="flex gap-3">
              <dt className="w-16 shrink-0 text-[13px] font-semibold">{r.label}</dt>
              <dd className="m-0 text-[13px] text-[color:var(--color-muted)]">{r.hint}</dd>
            </div>
          ))}
          <div className="flex gap-3">
            <dt className="w-16 shrink-0 text-[13px] font-semibold">Owner</dt>
            <dd className="m-0 text-[13px] text-[color:var(--color-muted)]">
              Company level: every project, billing, settings, and inviting people
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
