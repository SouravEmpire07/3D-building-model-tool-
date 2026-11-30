'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import { RESERVED_PROJECT_SLUGS } from '@/lib/tenant';
import { slugify, slugTyping } from '@/lib/slug';
import type { ProjectKind } from '@/types/db';
import { createOfficeProjectAction } from '@/server/office/actions/office-projects.actions';
import { safeAction } from '@/lib/office/safe-action';
import LocationField from './LocationField';

/**
 * Step 0, and nothing more.
 *
 * What kind of thing it is, what it is called, where it is, and the two lines
 * of general detail every listing carries. Then the project exists and the
 * work moves to the manage screen, which is where every other decision is
 * made, in layers, at whatever pace they want.
 *
 * The reason this screen is short is not tidiness. It is the first thing a new
 * client ever does in the product, and the version of it that asked for a site
 * plan, a coordinate box, an identifier pattern and a pricing table before it
 * would create anything is why nobody got past it.
 */

type Kind = 'plotted' | 'apartment' | 'managed_office';

/**
 * The offer, in the founder's words: plots, apartments, and commercial later.
 * Managed office is its own tile (decision 14); Commercial stays a placeholder
 * for shops and sale offices.
 */
const TYPES: { value: Kind | 'commercial'; label: string; note: string; ready: boolean }[] = [
  { value: 'plotted',    label: 'Plots',      note: 'Drawn straight on the site plan',      ready: true },
  { value: 'apartment',  label: 'Apartments', note: 'Blocks, towers, floors and units',     ready: true },
  { value: 'managed_office', label: 'Managed office', note: 'Compounds, towers, floors and suites', ready: true },
  { value: 'commercial', label: 'Commercial', note: 'Shops and offices — coming',           ready: false },
];

/**
 * How a unit's public identifier is composed. It belongs to Structure, not to
 * this screen, but the column is NOT NULL and its database default (`{number}`)
 * is only right for plots — an apartment created with it would give every
 * tower's 3rd floor flat 302 the same address. So it is seeded per kind here
 * and edited later, where it can be seen against real units.
 */
const PATTERN: Record<Exclude<Kind, 'managed_office'>, string> = {
  plotted: '{number}',
  apartment: '{building}-{floor}{number}',
  // No managed_office entry: office projects are created by public.office_create_project, which sets their own
  // pattern ('{number}' — an office unit's number already reads CODE-FFNN).
};

/**
 * Recognised so the message can be printed at the TYPE tiles rather than in the
 * error slot above the Create button. Scrolling someone back to the top and
 * leaving the explanation behind, off screen, is worse than not scrolling.
 */
const NO_TYPE = 'Choose a project type.';

interface Props {
  /** The company that will own this. Absent only for unscoped platform staff. */
  companyId?: string;
  /** Choices for unscoped platform staff. */
  companies?: { id: string; name: string }[];
  /** companyId → the host the public site is served from. */
  hosts: Record<string, string>;
  maptilerKey: string;
}

export default function CreateProject({
  companyId, companies, hosts, maptilerKey,
}: Props) {
  const router = useRouter();

  const [company, setCompany] = useState(companyId ?? companies?.[0]?.id ?? '');
  const [kind, setKind] = useState<Kind | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [description, setDescription] = useState('');
  const [rera, setRera] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const typeRef = useRef<HTMLDivElement>(null);

  const host = hosts[company] ?? '';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!kind) {
      setError(NO_TYPE);
      typeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (!company) { setError('Choose the company that owns this.'); return; }

    const finalSlug = slugify(slug) || slugify(name);
    if (!finalSlug) { setError('Give the project a name.'); nameRef.current?.focus(); return; }
    if ((RESERVED_PROJECT_SLUGS as readonly string[]).includes(finalSlug)) {
      setError(`“${finalSlug}” is reserved — that address is already a page on your site.`);
      return;
    }

    setSaving(true);

    // Office projects go through the layered path (action → service →
    // repository), which also creates the office settings row.
    if (kind === 'managed_office') {
      const res = await safeAction(createOfficeProjectAction({
        companyId: company, name, slug: finalSlug, description, rera, lat, lng,
      }));
      if (!res.ok) {
        setSaving(false);
        setError(res.error);
        return;
      }
      router.push(`/admin/projects/${res.data.id}`);
      router.refresh();
      return;
    }

    const db = createBrowserClient();
    const { data, error: err } = await db
      .from('projects')
      .insert({
        company_id: company,
        name: name.trim(),
        slug: finalSlug,
        kind: kind as ProjectKind,
        description: description.trim() || null,
        rera_number: rera.trim() || null,
        latitude: lat.trim() ? Number(lat) : null,
        longitude: lng.trim() ? Number(lng) : null,
        identifier_pattern: PATTERN[kind],
        is_published: false,
        map_view_enabled: true,
      })
      .select('id')
      .maybeSingle();

    if (err || !data) {
      setSaving(false);
      setError(readable(err, finalSlug));
      return;
    }

    // Straight into manage — creating is a doorway, never a destination.
    router.push(`/admin/projects/${data.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex max-w-[720px] flex-col gap-9">
      {companies && companies.length > 0 && (
        <Block title="Company">
          <label className="flex max-w-[320px] flex-col gap-1.5">
            <span className="pj-label">Owner</span>
            <select className="pj-field" value={company} onChange={(e) => setCompany(e.target.value)}>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        </Block>
      )}

      <Block title="Type">
        <div ref={typeRef} className="grid gap-2.5 sm:grid-cols-2">
          {TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              className="pj-choice"
              aria-pressed={kind === t.value}
              data-shape={t.ready ? 'capped' : 'soon'}
              disabled={!t.ready}
              onClick={() => { setKind(t.value as Kind); setError(null); }}
            >
              <span className="pj-choice-name">{t.label}</span>
              <span className="pj-choice-note">{t.note}</span>
            </button>
          ))}
        </div>
        {error === NO_TYPE && (
          <p role="status" className="pj-alert-t pj-open mt-2 text-[12.5px] font-medium">{NO_TYPE}</p>
        )}
      </Block>

      <Block title="Name and address">
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Project name</span>
            <input
              ref={nameRef}
              className="pj-field max-w-[420px]"
              required
              value={name}
              placeholder="Aster Grove"
              onChange={(e) => {
                setName(e.target.value);
                if (!slugTouched) setSlug(slugify(e.target.value));
              }}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Address on your site</span>
            <input
              className="pj-field pj-num max-w-[420px]"
              value={slug}
              placeholder="aster-grove"
              onChange={(e) => { setSlugTouched(true); setSlug(slugTyping(e.target.value)); }}
            />
            {/* The one place a URL is assembled in front of them. The host is
                theirs and cannot be changed here; only the last segment can. */}
            <span className="pj-well mt-0.5 inline-flex max-w-full items-baseline gap-0 self-start rounded px-2.5 py-1.5">
              <span className="pj-num pj-micro break-all">
                {host}/<span className="text-[color:var(--pj-ink)]">{slugify(slug) || 'project'}</span>
              </span>
            </span>
          </label>
        </div>
      </Block>

      <Block title="Location">
        <LocationField lat={lat} lng={lng} onChange={(a, b) => { setLat(a); setLng(b); }} maptilerKey={maptilerKey} />
      </Block>

      <Block title="General">
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Description</span>
            <textarea
              className="pj-field"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className="flex max-w-[320px] flex-col gap-1.5">
            <span className="pj-label">RERA number</span>
            <input className="pj-field pj-num" value={rera} onChange={(e) => setRera(e.target.value)} />
          </label>
        </div>
      </Block>

      {error && error !== NO_TYPE && (
        <p role="status" className="pj-alert-t pj-open max-w-[68ch] text-[12.5px] font-medium leading-relaxed">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2.5 border-t border-[color:var(--pj-line)] pt-6">
        <button className={`pj-btn ${saving ? 'pj-busy' : ''}`} type="submit" disabled={saving}>
          {saving ? 'Creating' : 'Create project'}
        </button>
        <button className="pj-btn pj-btn-ghost" type="button" onClick={() => router.push('/admin/projects')}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * A section is a serif head and its content. No subtitle slot: Type, Location
 * and General are nouns, and a paragraph under each explaining what a name
 * field is would be four paragraphs saying nothing.
 */
function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="pj-h2">{title}</h2>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

/**
 * The two refusals a person can act on. The plan limit is NOT one of them any
 * more: it is charged at publishing, so creating a draft cannot be capped.
 */
function readable(err: { message?: string; code?: string } | null, slug: string): string {
  const msg = err?.message ?? '';
  if (err?.code === '23505') {
    return `Another project already lives at /${slug}. Give this one a different address.`;
  }
  if (err?.code === '42501' || /row-level security/i.test(msg)) {
    return 'Your role cannot create projects here. Ask the company owner.';
  }
  return msg || 'Could not create the project.';
}
