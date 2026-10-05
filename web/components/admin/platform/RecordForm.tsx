'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { CompanySubscription, ProjectKind } from '@/types/db';
import { Message } from '@/components/admin/platform/bits';
import {
  CURRENCIES, KIND_LABEL, PERIOD_LABEL, PROJECT_KINDS,
  dateInputValue, day, limitState, money, moneyShort,
} from '@/components/admin/platform/record';

type Usage = {
  projects: number;
  byKind: Partial<Record<ProjectKind, number>>;
  members: number;
};

interface Props {
  companyId: string;
  name: string;
  /** The live address the slug produces, so "permanent" is concrete. */
  host: string;
  subscription: CompanySubscription | null;
  usage: Usage;
}

const PERIODS: { value: string; label: string }[] = [
  { value: '', label: 'Not set' },
  { value: 'monthly', label: 'Every month' },
  { value: 'annual', label: 'Every year' },
  { value: 'one_time', label: 'One-time' },
];

/** '' ⇒ unlimited (or, per kind, none). Anything else goes as a number. */
function num(value: string): number | null {
  const t = value.trim();
  return t === '' ? null : Number(t);
}

/**
 * The company record: what they are called, what they were sold, when it ends
 * and what they pay. Platform staff only — the route re-checks that from the
 * caller's own member row, so this form is convenience, not security.
 *
 * Limits show current usage beside them on purpose. Lowering a limit below
 * what a client already has is allowed and never deletes anything; it only
 * blocks growth, and you should be able to see that you are doing it.
 */
export default function RecordForm({
  companyId, name: initialName, host, subscription, usage,
}: Props) {
  const router = useRouter();
  const sub = subscription;

  const [name, setName] = useState(initialName);
  const [mode, setMode] = useState<'total' | 'per_type'>(
    sub?.project_limit_mode === 'per_type' ? 'per_type' : 'total',
  );
  const [maxProjects, setMaxProjects] = useState(
    sub?.max_projects === null || sub?.max_projects === undefined ? '' : String(sub.max_projects),
  );
  const [kindLimits, setKindLimits] = useState<Record<string, string>>(() => {
    const stored = (sub?.max_projects_by_kind ?? {}) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const kind of PROJECT_KINDS) {
      const n = Number(stored[kind]);
      out[kind] = Number.isFinite(n) ? String(Math.floor(n)) : '';
    }
    return out;
  });
  const [maxMembers, setMaxMembers] = useState(
    sub?.max_members === null || sub?.max_members === undefined ? '' : String(sub.max_members),
  );
  const [expiresAt, setExpiresAt] = useState(dateInputValue(sub?.expires_at));
  const [grace, setGrace] = useState(String(sub?.suspend_grace_days ?? 14));
  const [amount, setAmount] = useState(sub?.contract_amount == null ? '' : String(sub.contract_amount));
  const [period, setPeriod] = useState(sub?.contract_period ?? '');
  const [perProject, setPerProject] = useState(
    sub?.per_project_amount == null ? '' : String(sub.per_project_amount),
  );
  const [currency, setCurrency] = useState(sub?.currency ?? 'INR');
  const [notes, setNotes] = useState(sub?.notes ?? '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // The one combination the server refuses, said before the round trip does.
  const commercialOk = amount.trim() === '' || period !== '';

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!commercialOk) return;
    setSaving(true); setError(null); setSaved(false);

    const byKind: Record<string, number | null> = {};
    for (const kind of PROJECT_KINDS) byKind[kind] = num(kindLimits[kind] ?? '');

    const res = await fetch(`/api/admin/companies/${companyId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        projectLimitMode: mode,
        maxProjects: mode === 'total' ? num(maxProjects) : null,
        maxProjectsByKind: mode === 'per_type' ? byKind : {},
        maxMembers: num(maxMembers),
        expiresAt: expiresAt || null,
        suspendGraceDays: num(grace) ?? 14,
        contractAmount: num(amount),
        contractPeriod: period || null,
        perProjectAmount: num(perProject),
        currency,
        notes: notes.trim() || null,
      }),
    });
    const body = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) { setError(body.error ?? 'Could not save.'); return; }
    setSaved(true);
    router.refresh();
  }

  const amountRead = money(num(amount), currency);
  const amountShort = moneyShort(num(amount), currency);
  const perProjectRead = money(num(perProject), currency);
  const projectCap = mode === 'total' ? num(maxProjects) : null;
  const projectStateNow = limitState(usage.projects, projectCap);
  const memberStateNow = limitState(usage.members, num(maxMembers));

  return (
    <form onSubmit={save} className="flex flex-col gap-7">
      {!sub && (
        <p className="pl-lead">No subscription row — saving creates one. The site is live meanwhile.</p>
      )}

      <Group title="Identity">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Name">
            <input className="pl-field" value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          {/* Not a disabled input. The address can never change, so it is a
              fact about the company, and a fact is text — an input nobody can
              type in only asks to be typed in. */}
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="pl-field-label">Address</span>
            <p className="pl-num break-all pt-[7px] text-[13px]">{host}</p>
            {/* One word, and it earns it: nothing on screen suggests that this
                is the one field on the record that can never be changed. */}
            <span className="pl-field-hint">Permanent.</span>
          </div>
        </div>
      </Group>

      {/* Both fragments are things the screen cannot otherwise say: an empty
          field looks like zero, and a cap set below current usage looks like it
          is about to delete something. */}
      <Group title="Limits" note="Blank is unlimited. Lowering a cap deletes nothing.">
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Radio name="limit-mode" checked={mode === 'total'} onChange={() => setMode('total')}
                 label="One total" />
          <Radio name="limit-mode" checked={mode === 'per_type'} onChange={() => setMode('per_type')}
                 label="Per kind" />
        </div>

        {mode === 'total' ? (
          <div className="grid gap-3.5 sm:grid-cols-3">
            <Field
              label="Projects"
              hint={`${usage.projects} now${projectStateNow === 'over' ? ' — over the cap' : projectStateNow === 'at' ? ' — at the cap' : ''}`}
              tone={projectStateNow === 'over' ? 'bad' : projectStateNow === 'at' ? 'warn' : undefined}
            >
              <input className="pl-field pl-num" type="number" min={0} step={1} placeholder="Unlimited"
                     value={maxProjects} onChange={(e) => setMaxProjects(e.target.value)} />
            </Field>
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-4">
            {PROJECT_KINDS.map((kind) => {
              const used = usage.byKind[kind] ?? 0;
              const cap = num(kindLimits[kind] ?? '') ?? 0;
              const state = limitState(used, cap);
              return (
                <Field
                  key={kind}
                  label={KIND_LABEL[kind]}
                  hint={`${used} now${state === 'over' ? ' — over' : state === 'at' ? ' — at the cap' : ''}`}
                  tone={state === 'over' ? 'bad' : state === 'at' ? 'warn' : undefined}
                >
                  <input className="pl-field pl-num" type="number" min={0} step={1} placeholder="0"
                         value={kindLimits[kind] ?? ''}
                         onChange={(e) => setKindLimits((k) => ({ ...k, [kind]: e.target.value }))} />
                </Field>
              );
            })}
            <p className="pl-field-hint sm:col-span-4">Blank is none, not unlimited.</p>
          </div>
        )}

        <div className="grid gap-3.5 sm:grid-cols-3">
          <Field
            label="Members"
            hint={`${usage.members} active now${memberStateNow === 'over' ? ' — over the cap' : memberStateNow === 'at' ? ' — at the cap' : ''}`}
            tone={memberStateNow === 'over' ? 'bad' : memberStateNow === 'at' ? 'warn' : undefined}
          >
            <input className="pl-field pl-num" type="number" min={0} step={1} placeholder="Unlimited"
                   value={maxMembers} onChange={(e) => setMaxMembers(e.target.value)} />
          </Field>
        </div>
      </Group>

      {/* What the date DOES is the non-obvious part, so it sits on the date,
          not in a paragraph over the pair. */}
      <Group title="Term">
        <div className="grid gap-3.5 sm:grid-cols-3">
          <Field label="Expires on" hint="Blank never expires. On this date the site goes dark.">
            <input className="pl-field pl-num" type="date" value={expiresAt}
                   onChange={(e) => setExpiresAt(e.target.value)} />
          </Field>
          <Field label="Suspension period" hint="Days from suspension to soft delete">
            <input className="pl-field pl-num" type="number" min={0} step={1} placeholder="14"
                   value={grace} onChange={(e) => setGrace(e.target.value)} />
          </Field>
        </div>
      </Group>

      <Group title="Commercial" note="Visible to the client. Nothing is billed automatically.">
        <div className="grid gap-3.5 sm:grid-cols-4">
          <Field
            label="Contract amount"
            hint={amountRead ? `${amountRead}${amountShort ? ` · ${amountShort}` : ''}` : undefined}
          >
            <input className="pl-field pl-num" type="number" min={0} step="0.01" value={amount}
                   onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field
            label="Charged"
            hint={period ? PERIOD_LABEL[period as keyof typeof PERIOD_LABEL] : 'Required if there is an amount'}
            tone={commercialOk ? undefined : 'bad'}
          >
            <select className="pl-field" value={period} aria-invalid={!commercialOk}
                    onChange={(e) => setPeriod(e.target.value)}>
              {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </Field>
          <Field label="Per project" hint={perProjectRead ?? undefined}>
            <input className="pl-field pl-num" type="number" min={0} step="0.01" value={perProject}
                   onChange={(e) => setPerProject(e.target.value)} />
          </Field>
          <Field label="Currency">
            <select className="pl-field pl-num" value={currency}
                    onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Notes" hint="Internal.">
          <textarea className="pl-field resize-y" rows={2} value={notes}
                    onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </Group>

      {error && <Message tone="bad">{error}</Message>}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[color:var(--pl-line-soft)] pt-5">
        <button className={`pl-btn ${saving ? 'pl-busy' : ''}`} type="submit"
                disabled={saving || !commercialOk}>
          {saving ? 'Saving' : 'Save record'}
        </button>
        {!commercialOk && (
          <span className="pl-alert-t text-[12.5px] font-medium">
            Say how often the amount is charged.
          </span>
        )}
        {saved && <span role="status" className="pl-act-t text-[12.5px] font-medium">Saved</span>}
        {sub && (
          <span className="pl-num pl-micro ml-auto">updated {day(sub.updated_at)}</span>
        )}
      </div>
    </form>
  );
}

/**
 * A field group inside the record. Its head is SANS, not the serif the page
 * sections use: a serif at this level would compete with the section title
 * above it, and the ramp has to keep saying which of the two is the parent.
 */
function Group({ title, note, children }: {
  title: string; note?: string; children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3.5">
      <div>
        <h3 className="text-[13px] font-semibold tracking-[-0.005em]">{title}</h3>
        {note && <p className="pl-field-hint mt-0.5 max-w-[70ch]">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Field({
  label, hint, tone, children,
}: {
  label: string; hint?: string; tone?: 'warn' | 'bad'; children: React.ReactNode;
}) {
  // A cap that is merely REACHED gets weight and full ink; only a cap that is
  // BREACHED spends the red. There is no third colour to reach for.
  const hintClass =
    tone === 'bad' ? 'pl-alert-t font-medium'
      : tone === 'warn' ? 'font-medium text-[color:var(--pl-ink-2)]'
        : '';
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="pl-field-label">{label}</span>
      {children}
      {hint && <span className={`pl-field-hint ${hintClass}`}>{hint}</span>}
    </label>
  );
}

/** "One total" and "Per kind" say it. A gloss under each was the label again. */
function Radio({
  name, checked, onChange, label,
}: {
  name: string; checked: boolean; onChange: () => void; label: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2">
      <input type="radio" name={name} checked={checked} onChange={onChange}
             // Without this the native radio paints the SYSTEM accent, which on
             // Windows is a blue — the one hue this surface does not own.
             className="accent-[color:var(--pl-act)]" />
      <span className="text-[13px] font-medium">{label}</span>
    </label>
  );
}
