'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { isValidCompanySlug } from '@/lib/tenant';
import type { ProjectKind } from '@/types/db';
import { CopyButton, CopyLink, EnterButton, Message } from '@/components/admin/platform/bits';
import { businessToday } from '@/lib/business-day';

interface LeadSummary {
  name: string;
  companyName: string | null;
  phone: string;
  city: string | null;
  alreadyConverted: boolean;
}

interface Props {
  /** "xploresft.com" in production, "localhost:3007" in dev — drives the address preview. */
  hostSuffix: string;
  /** Set when we arrived from Leads → Convert; marked converted after a successful create. */
  leadId?: string | null;
  initialName?: string;
  initialOwnerEmail?: string;
  /** Read server-side from the row, not the URL. Null unless converting. */
  leadSummary?: LeadSummary | null;
}

interface Created {
  id: string; slug: string; name: string;
  tenantHost: string; tenantUrl: string;
  adminHost: string; adminUrl: string;
  ownerEmail: string; password: string;
}

const KINDS: { kind: ProjectKind; label: string }[] = [
  { kind: 'plotted', label: 'Plotted' },
  { kind: 'apartment', label: 'Apartment' },
  { kind: 'villa', label: 'Villa' },
  { kind: 'mixed', label: 'Mixed' },
  { kind: 'managed_office', label: 'Managed office' },
];

const CURRENCIES = ['INR', 'USD', 'AED', 'EUR', 'GBP', 'SGD'];

const SLUG_MAX = 40;

/** Same shape the DB accepts: a lowercase DNS label of at most 40 chars. */
function slugify(v: string) {
  // The trailing trim happens AFTER the cut: a name that lands on the limit
  // would otherwise keep the hyphen the cut itself created.
  return v.toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/, '');
}

/**
 * No 0/O and no 1/l/I — this password gets read aloud on a phone call or
 * pasted into a chat, so every glyph has to survive transcription. Grouped in
 * fours for the same reason. crypto.getRandomValues, never Math.random.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function generatePassword() {
  const bytes = new Uint32Array(16);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

/**
 * Creating a company is the one act on this console that makes money start,
 * so the form is deliberately unhurried: every irreversible choice (the
 * address above all) states its consequence next to itself, and the button
 * refuses until the whole record is coherent rather than letting the server
 * say no after the fact.
 */
export default function CreateCompany({
  hostSuffix, leadId = null, initialName = '', initialOwnerEmail = '', leadSummary = null,
}: Props) {
  const router = useRouter();

  const [name, setName] = useState(initialName);
  const [slug, setSlug] = useState(slugify(initialName));
  const [slugEdited, setSlugEdited] = useState(false);

  const [limitMode, setLimitMode] = useState<'total' | 'per_type'>('total');
  const [maxProjects, setMaxProjects] = useState('');
  const [byKind, setByKind] = useState<Record<string, string>>({});
  const [maxMembers, setMaxMembers] = useState('');

  const [ownerEmail, setOwnerEmail] = useState(initialOwnerEmail);
  const [password, setPassword] = useState('');

  const [expiresAt, setExpiresAt] = useState('');
  const [suspendGraceDays, setSuspendGraceDays] = useState('14');

  const [contractAmount, setContractAmount] = useState('');
  const [contractPeriod, setContractPeriod] = useState('');
  const [perProjectAmount, setPerProjectAmount] = useState('');
  const [currency, setCurrency] = useState('INR');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [leadWarning, setLeadWarning] = useState<string | null>(null);

  // Generated after mount, not during render: the server and the browser would
  // otherwise produce different HTML and React would throw a hydration error.
  useEffect(() => { setPassword(generatePassword()); }, []);

  const slugOk = slug.length > 0 && slug.length <= SLUG_MAX && isValidCompanySlug(slug);
  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ownerEmail.trim());
  const passwordOk = password.trim().length >= 10;
  const expiryPast = expiresAt !== '' && expiresAt < businessToday();
  // An amount with no period is the one combination the server refuses, so the
  // button says so rather than letting the round trip say it.
  const commercialOk = contractAmount === '' || contractPeriod !== '';
  const ready = name.trim().length >= 2 && slugOk && emailOk && passwordOk && commercialOk && !busy;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true); setError(null);

    const res = await fetch('/api/admin/companies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        slug,
        ownerEmail: ownerEmail.trim().toLowerCase(),
        password,
        projectLimitMode: limitMode,
        maxProjects: limitMode === 'total' ? maxProjects : '',
        maxProjectsByKind: limitMode === 'per_type' ? byKind : {},
        maxMembers,
        expiresAt,
        suspendGraceDays,
        contractAmount,
        contractPeriod,
        perProjectAmount,
        currency,
      }),
    });
    const bodyJson = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      setError(bodyJson.error ?? 'Could not create the company.');
      return;
    }
    const company = bodyJson as Created;

    // The lead leaves the default list only once it is linked. A failure here
    // is worth saying out loud but must never look like the company failed —
    // it exists, and this is bookkeeping.
    if (leadId) {
      try {
        const patch = await fetch(`/api/admin/saas-leads/${leadId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'converted', converted_company_id: company.id }),
        });
        if (!patch.ok) setLeadWarning('The enquiry could not be marked converted — do it from BookSFT leads.');
      } catch {
        setLeadWarning('The enquiry could not be marked converted — do it from BookSFT leads.');
      }
    }

    setBusy(false);
    setCreated(company);
    router.refresh();
  }

  if (created) return <Handover created={created} leadWarning={leadWarning} />;

  return (
    <form onSubmit={submit} className="flex flex-col gap-9">
      {/* No line under the title. The form below is the explanation. */}
      <header>
        <h1 className="pl-title-lg">New company</h1>
        {leadSummary && (
          <p className="pl-meta mt-2 max-w-[70ch]">
            Converting{' '}
            <b className="font-semibold text-[color:var(--pl-ink)]">{leadSummary.name}</b>
            {leadSummary.companyName ? ` at ${leadSummary.companyName}` : ''}
            <span className="pl-num"> {leadSummary.phone}</span>
            {leadSummary.city ? `, ${leadSummary.city}` : ''}.{' '}
            {leadSummary.alreadyConverted
              ? 'Already converted — this will re-link it.'
              : 'Marked converted on create.'}
          </p>
        )}
      </header>

      <Card title="Identity">
        <Grid>
          <Field label="Company name" required>
          <input
            className="pl-field" required autoFocus value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!slugEdited) setSlug(slugify(e.target.value));
            }}
          />
          </Field>

          <Field label="Address" required>
          <div className="flex items-stretch">
            <input
              className="pl-field pl-num min-w-0 rounded-r-none" required value={slug}
              spellCheck={false} aria-invalid={Boolean(slug) && !slugOk}
              onChange={(e) => { setSlugEdited(true); setSlug(slugify(e.target.value)); }}
            />
            <span className="pl-num flex shrink-0 items-center rounded-r-[6px] border border-l-0 border-[color:var(--pl-line-strong)] bg-[color:var(--pl-ground)] px-2.5 text-[12.5px] text-[color:var(--pl-muted)]">
              .{hostSuffix}
            </span>
          </div>
          {slug && !slugOk ? (
            <span className="pl-alert-t block text-[12px] font-medium">
              Not usable: lowercase letters, digits and hyphens only, up to {SLUG_MAX} characters,
              and not a reserved word (admin, www, api, app, cdn, booksft…).
            </span>
          ) : (
            // "Permanent" plus the two addresses it produces. The addresses are
            // not explanation — they are the thing being decided.
            <span className="pl-field-hint">
              <b className="font-semibold text-[color:var(--pl-ink)]">Permanent.</b>{' '}
              <span className="pl-num">{slug || 'name'}.{hostSuffix}</span> and{' '}
              <span className="pl-num">{slug || 'name'}.admin.{hostSuffix}</span>
            </span>
          )}
          </Field>
        </Grid>
      </Card>

      {/* The one fact nobody guesses: this app sends no mail, so the password
          only reaches them if the operator reads it out. */}
      <Card title="Owner" note="No email is sent — hand the password over yourself.">
        <Grid>
          <Field label="Email" required>
            <input
              className="pl-field" type="email" required autoComplete="off" value={ownerEmail}
              aria-invalid={Boolean(ownerEmail) && !emailOk}
              onChange={(e) => setOwnerEmail(e.target.value)}
            />
          </Field>
          <Field label="Temporary password" required>
            <div className="flex items-stretch gap-1.5">
              <input
                className="pl-field pl-num min-w-0" required autoComplete="off" spellCheck={false}
                value={password} aria-invalid={!passwordOk}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setPassword(generatePassword())}
                className="pl-btn pl-btn-ghost pl-btn-sm shrink-0"
              >
                New
              </button>
            </div>
            {!passwordOk && (
              <span className="pl-alert-t block text-[12px] font-medium">At least 10 characters.</span>
            )}
          </Field>
        </Grid>
      </Card>

      <Card title="Limits" note="Blank is no limit.">
        <div>
          <span className="pl-field-label">Projects</span>
          {/* A neutral choice — nothing goes live or dark because of it — so
              the chosen segment is cream and no hue is spent. */}
          <div role="group" aria-label="How projects are capped" className="pl-seg mt-1.5">
            {([['total', 'One total'], ['per_type', 'Per kind']] as const).map(([value, label]) => (
              <button
                key={value} type="button" aria-pressed={limitMode === value}
                onClick={() => setLimitMode(value)}
                className="pl-seg-item"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {limitMode === 'total' ? (
          <Field label="Projects of any kind">
            <input
              className="pl-field pl-num sm:max-w-[180px]" type="number" min={0} step={1}
              placeholder="Unlimited" value={maxProjects}
              onChange={(e) => setMaxProjects(e.target.value)}
            />
          </Field>
        ) : (
          <div>
            <span className="pl-field-label">A cap for each kind</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {KINDS.map(({ kind, label }) => (
                <label key={kind} className="flex flex-col gap-1">
                  <span className="pl-meta">{label}</span>
                  <input
                    className="pl-field pl-num" type="number" min={0} step={1} placeholder="0"
                    value={byKind[kind] ?? ''}
                    onChange={(e) => setByKind((p) => ({ ...p, [kind]: e.target.value }))}
                  />
                </label>
              ))}
            </div>
            {/* The one place the mode's default INVERTS: blank means none here
                and unlimited everywhere else on the form. */}
            <p className="pl-field-hint mt-2">
              Blank is <b className="text-[color:var(--pl-ink)]">none</b>, not unlimited.
            </p>
          </div>
        )}

        <Field label="Members" hint="Owner included.">
          <input
            className="pl-field pl-num sm:max-w-[180px]" type="number" min={0} step={1}
            placeholder="Unlimited" value={maxMembers}
            onChange={(e) => setMaxMembers(e.target.value)}
          />
        </Field>
      </Card>

      <Card title="Term">
        <Grid>
          <Field label="Expires" hint="Blank never expires. On this date the site goes dark.">
            <input
              className="pl-field pl-num" type="date" value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
            {expiryPast && (
              <span className="block text-[12px] font-medium text-[color:var(--pl-ink)]">
                That date has passed — this company will suspend on the next run.
              </span>
            )}
          </Field>
          <Field label="Suspension period (days)" hint="Days from suspension to soft delete.">
            <input
              className="pl-field pl-num" type="number" min={0} step={1} value={suspendGraceDays}
              onChange={(e) => setSuspendGraceDays(e.target.value)}
            />
          </Field>
        </Grid>
      </Card>

      <Card title="Commercial" note="Visible to the client.">
        <Grid>
          <Field label="Contract amount">
            <input
              className="pl-field pl-num" type="number" min={0} step="0.01" placeholder="—"
              value={contractAmount} onChange={(e) => setContractAmount(e.target.value)}
            />
          </Field>
          <Field label="Charged" required={contractAmount !== ''}>
            <select
              className="pl-field" value={contractPeriod} aria-invalid={!commercialOk}
              onChange={(e) => setContractPeriod(e.target.value)}
            >
              <option value="">—</option>
              <option value="monthly">Monthly</option>
              <option value="annual">Annually</option>
              <option value="one_time">One time</option>
            </select>
            {!commercialOk && (
              <span className="pl-alert-t block text-[12px] font-medium">
                Say how often the amount is charged.
              </span>
            )}
          </Field>
        </Grid>
        <Grid>
          <Field label="Per project">
            <input
              className="pl-field pl-num" type="number" min={0} step="0.01" placeholder="—"
              value={perProjectAmount} onChange={(e) => setPerProjectAmount(e.target.value)}
            />
          </Field>
          <Field label="Currency">
            <select className="pl-field pl-num" value={currency}
                    onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
        </Grid>
      </Card>

      {error && <Message tone="bad">{error}</Message>}

      <div className="flex flex-wrap items-center gap-2.5">
        <button className={`pl-btn ${busy ? 'pl-busy' : ''}`} type="submit" disabled={!ready}>
          {busy ? 'Creating' : 'Create company'}
        </button>
        <button className="pl-btn pl-btn-ghost" type="button" onClick={() => router.back()}>
          Cancel
        </button>
        {/* Only reason enough type to say why the button will not move. */}
        {!ready && !busy && (
          <span className="pl-micro">Needs a name, address, owner email and a 10-character password.</span>
        )}
      </div>
    </form>
  );
}

/**
 * Shown once, and only here: the password is never stored in a readable form
 * and never returned by any later request. If this screen is lost, the super
 * admin resets the password from Manage.
 *
 * It is laid out as the thing it actually is — a message about to be sent to a
 * person — so the fastest path is one button that copies all of it, and the
 * individual copies are there for when it is being read down a phone line.
 */
function Handover({ created, leadWarning }: { created: Created; leadWarning: string | null }) {
  const handover = [
    `${created.name} — your admin`,
    `Admin: ${created.adminUrl}`,
    `Site: ${created.tenantUrl}`,
    `Email: ${created.ownerEmail}`,
    `Temporary password: ${created.password}`,
    'You will be asked to set your own password the first time you sign in.',
  ].join('\n');

  return (
    <div className="flex flex-col gap-9">
      <header>
        <h1 className="pl-title-lg">{created.name} is live</h1>
        <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-2.5 sm:grid-cols-[auto_1fr]">
          <dt className="pl-meta">Public site</dt>
          <dd className="m-0"><CopyLink url={created.tenantUrl} /></dd>
          <dt className="pl-meta">Admin</dt>
          <dd className="m-0"><CopyLink url={created.adminUrl} /></dd>
        </dl>
      </header>

      {/*
        The one filled surface on the screen. It is not a coloured banner — the
        password earns a container because it is the single thing here that
        cannot be recovered once this page is left, and the 21px mono does the
        rest of the shouting.
      */}
      <section className="border-t border-[color:var(--pl-line)] pt-6">
        <h2 className="pl-h2">Hand these over now</h2>
        {/* Kept: this is the only screen the password ever appears on. */}
        <p className="pl-lead mt-1">
          Nothing is emailed. Shown once — if it is lost, reset it from Manage.
        </p>

        <div className="pl-well mt-4 p-4">
          <p className="pl-field-label">Email</p>
          <p className="pl-num mt-0.5 break-all text-[14px]">{created.ownerEmail}</p>

          <p className="pl-field-label mt-3.5">Temporary password</p>
          <p className="pl-num mt-0.5 break-all text-[21px] font-semibold tracking-[0.05em]">
            {created.password}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <CopyButton value={handover} label="Copy the whole message" className="pl-btn pl-btn-sm" />
            <CopyButton value={created.password} label="Copy password only" className="pl-btn pl-btn-ghost pl-btn-sm" />
            <CopyButton value={created.ownerEmail} label="Copy email" className="pl-btn pl-btn-ghost pl-btn-sm" />
          </div>
        </div>

        {/* The three-step list that used to sit here is the message the copy
            button already writes. Two places saying it is one too many. */}
      </section>

      {leadWarning && <Message tone="bad">{leadWarning}</Message>}

      {/* The one emerald on this screen is the copy above: handing the sign-in
          over IS the act. These three are just where you go next. */}
      <div className="flex flex-wrap gap-2.5 border-t border-[color:var(--pl-line)] pt-6">
        <Link href={`/admin/platform/companies/${created.id}`} className="pl-btn pl-btn-ghost">
          Manage company
        </Link>
        <EnterButton
          companyId={created.id}
          current={false}
          label="Enter as this company"
          className="pl-btn pl-btn-ghost"
        />
        <Link href="/admin/platform" className="pl-btn pl-btn-ghost">All companies</Link>
      </div>
    </div>
  );
}

function Card({ title, note, children }: {
  title: string; note?: string; children: React.ReactNode;
}) {
  return (
    <section className="border-t border-[color:var(--pl-line)] pt-6">
      <h2 className="pl-h2">{title}</h2>
      {note && <p className="pl-field-hint mt-1 max-w-[70ch]">{note}</p>}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3.5 sm:grid-cols-2">{children}</div>;
}

function Field({
  label, hint, required, children,
}: { label: string; hint?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="pl-field-label">
        {label}
        {required && <span aria-hidden className="pl-alert-t ml-1">*</span>}
        {required && <span className="sr-only"> (required)</span>}
      </span>
      {children}
      {hint && <span className="pl-field-hint">{hint}</span>}
    </label>
  );
}
