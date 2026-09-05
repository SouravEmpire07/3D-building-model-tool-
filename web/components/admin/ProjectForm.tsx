'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import { deriveGeoBounds } from '@/lib/geo';
import type { Project, ProjectKind } from '@/types/db';

const KINDS: { value: ProjectKind; label: string; hint: string }[] = [
  { value: 'plotted',   label: 'Plotted',   hint: 'Plots drawn straight on the site plan' },
  { value: 'apartment', label: 'Apartment', hint: 'Towers, floors and units' },
  { value: 'villa',     label: 'Villa',     hint: 'Many single-floor buildings' },
  { value: 'mixed',     label: 'Mixed',     hint: 'Plots and buildings together' },
];

/** Sensible identifier pattern per kind. The owner can still override it. */
const DEFAULT_PATTERN: Record<ProjectKind, string> = {
  plotted: '{number}',
  apartment: '{building}-{floor}{number}',
  villa: '{building}-{number}',
  mixed: '{building}-{floor}{number}',
};

interface Props {
  /** Fixed company for a company member. Omitted for platform staff. */
  companyId?: string;
  /** Choices for platform staff, who aren't scoped to one company. */
  companies?: { id: string; name: string }[];
  project?: Project;
}

export default function ProjectForm({ companyId, companies, project }: Props) {
  const router = useRouter();
  const editing = Boolean(project);
  const [company, setCompany] = useState(
    project?.company_id ?? companyId ?? companies?.[0]?.id ?? '',
  );

  const [name, setName] = useState(project?.name ?? '');
  const [slug, setSlug] = useState(project?.slug ?? '');
  const [kind, setKind] = useState<ProjectKind>(project?.kind ?? 'apartment');
  const [description, setDescription] = useState(project?.description ?? '');
  const [pattern, setPattern] = useState(project?.identifier_pattern ?? DEFAULT_PATTERN.apartment);
  const [lat, setLat] = useState(project?.latitude?.toString() ?? '');
  const [lng, setLng] = useState(project?.longitude?.toString() ?? '');
  const [planW, setPlanW] = useState(project?.site_plan_width?.toString() ?? '2000');
  const [planH, setPlanH] = useState(project?.site_plan_height?.toString() ?? '1400');
  const [siteMetres, setSiteMetres] = useState('300');
  const [rate, setRate] = useState(project?.base_rate_per_sqft?.toString() ?? '');
  const [rise, setRise] = useState(project?.floor_rise_per_sqft?.toString() ?? '0');
  const [riseFrom, setRiseFrom] = useState(project?.floor_rise_from_level?.toString() ?? '0');
  const [rera, setRera] = useState(project?.rera_number ?? '');
  const [published, setPublished] = useState(project?.is_published ?? false);
  const [mapEnabled, setMapEnabled] = useState(project?.map_view_enabled ?? true);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function onKindChange(k: ProjectKind) {
    setKind(k);
    // Only steer the pattern while it is still a default — never clobber a
    // pattern the owner has deliberately edited.
    if (Object.values(DEFAULT_PATTERN).includes(pattern)) setPattern(DEFAULT_PATTERN[k]);
  }

  function slugify(v: string) {
    return v.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    const latN = lat ? Number(lat) : null;
    const lngN = lng ? Number(lng) : null;
    const w = Number(planW) || 2000;
    const h = Number(planH) || 1400;

    // Georeference as soon as we have a location and a canvas size — without
    // geo_bounds nothing can be placed on the map.
    const geo =
      latN != null && lngN != null && Number(siteMetres) > 0
        ? deriveGeoBounds(latN, lngN, w, h, Number(siteMetres))
        : (project?.geo_bounds ?? null);

    const payload = {
      company_id: company,
      name: name.trim(),
      slug: slug.trim() || slugify(name),
      kind,
      description: description.trim() || null,
      identifier_pattern: pattern.trim() || DEFAULT_PATTERN[kind],
      latitude: latN,
      longitude: lngN,
      site_plan_width: w,
      site_plan_height: h,
      geo_bounds: geo,
      base_rate_per_sqft: rate ? Number(rate) : null,
      floor_rise_per_sqft: Number(rise) || 0,
      floor_rise_from_level: Number(riseFrom) || 0,
      rera_number: rera.trim() || null,
      is_published: published,
      map_view_enabled: mapEnabled,
    };

    if (!company) { setError('Choose a company first.'); setSaving(false); return; }

    const db = createBrowserClient();
    const res = editing
      ? await db.from('projects').update(payload).eq('id', project!.id).select('id').maybeSingle()
      : await db.from('projects').insert(payload).select('id').maybeSingle();

    setSaving(false);
    if (res.error) { setError(res.error.message); return; }
    router.push(`/admin/projects/${res.data?.id ?? project?.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      {companies && companies.length > 0 && !editing && (
        <Section title="Company" note="You're signed in as platform staff, so pick who owns this project.">
          <Field label="Company">
            <select className="field" value={company} onChange={(e) => setCompany(e.target.value)}>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        </Section>
      )}

      <Section title="Identity">
        <Grid>
          <Field label="Name">
            <input className="field" required value={name}
                   onChange={(e) => {
                     setName(e.target.value);
                     if (!editing) setSlug(slugify(e.target.value));
                   }} />
          </Field>
          <Field label="URL slug" hint="Appears as /your-slug on your site">
            <input className="field mono" required value={slug}
                   onChange={(e) => setSlug(slugify(e.target.value))} />
          </Field>
        </Grid>
        <Field label="Description">
          <textarea className="field" rows={2} value={description}
                    onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </Section>

      <Section title="Type">
        <div className="grid gap-2 sm:grid-cols-4">
          {KINDS.map((k) => (
            <button key={k.value} type="button" onClick={() => onKindChange(k.value)}
                    aria-pressed={kind === k.value}
                    className={`rounded-lg border p-3 text-left transition ${
                      kind === k.value
                        ? 'border-[color:var(--color-accent)] bg-[color:var(--color-accent-bg)]'
                        : 'border-[color:var(--color-line)] bg-white hover:border-[color:var(--color-faint)]'
                    }`}>
              <span className="block text-[13.5px] font-semibold">{k.label}</span>
              <span className="mt-0.5 block text-[11.5px] leading-snug text-[color:var(--color-muted)]">
                {k.hint}
              </span>
            </button>
          ))}
        </div>
        <Field label="Unit identifier pattern"
               hint="Tokens for levels that don't exist collapse away. {block} {building} {floor} {number}">
          <input className="field mono" value={pattern} onChange={(e) => setPattern(e.target.value)} />
        </Field>
      </Section>

      <Section title="Location" note="Needed before the project can appear on the map.">
        <Grid>
          <Field label="Latitude">
            <input className="field mono" inputMode="decimal" value={lat}
                   onChange={(e) => setLat(e.target.value)} placeholder="12.9698" />
          </Field>
          <Field label="Longitude">
            <input className="field mono" inputMode="decimal" value={lng}
                   onChange={(e) => setLng(e.target.value)} placeholder="77.7500" />
          </Field>
        </Grid>
        <Grid cols={3}>
          <Field label="Site plan width (px)">
            <input className="field mono" inputMode="numeric" value={planW}
                   onChange={(e) => setPlanW(e.target.value)} />
          </Field>
          <Field label="Site plan height (px)">
            <input className="field mono" inputMode="numeric" value={planH}
                   onChange={(e) => setPlanH(e.target.value)} />
          </Field>
          <Field label="Site width (metres)" hint="How wide the site really is">
            <input className="field mono" inputMode="numeric" value={siteMetres}
                   onChange={(e) => setSiteMetres(e.target.value)} />
          </Field>
        </Grid>
      </Section>

      <Section title="Pricing" note="Every unit's price derives from these unless it overrides the rate.">
        <Grid cols={3}>
          <Field label="Base rate (₹/ft²)">
            <input className="field mono" inputMode="numeric" value={rate}
                   onChange={(e) => setRate(e.target.value)} placeholder="7400" />
          </Field>
          <Field label="Floor rise (₹/ft² per level)">
            <input className="field mono" inputMode="numeric" value={rise}
                   onChange={(e) => setRise(e.target.value)} />
          </Field>
          <Field label="Rise starts above level">
            <input className="field mono" inputMode="numeric" value={riseFrom}
                   onChange={(e) => setRiseFrom(e.target.value)} />
          </Field>
        </Grid>
      </Section>

      <Section title="Publishing">
        <Field label="RERA number" hint="Shown on the listing, as the regulation requires">
          <input className="field mono" value={rera} onChange={(e) => setRera(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-5 pt-1">
          <Toggle label="Published" checked={published} onChange={setPublished}
                  hint="Visible on your public site" />
          <Toggle label="Map view" checked={mapEnabled} onChange={setMapEnabled}
                  hint="Show this project on the map" />
        </div>
      </Section>

      {error && (
        <p className="rounded-md bg-[#fdecec] px-3 py-2 text-[13px] font-medium text-[color:var(--color-booked)]">
          {error}
        </p>
      )}

      <div className="flex gap-2.5">
        <button className="btn" type="submit" disabled={saving}>
          {saving ? 'Saving…' : editing ? 'Save changes' : 'Create project'}
        </button>
        <button className="btn btn-ghost" type="button" onClick={() => router.back()}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="panel p-5">
      <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
      {note && <p className="mt-0.5 text-[12.5px] text-[color:var(--color-muted)]">{note}</p>}
      <div className="mt-4 flex flex-col gap-3.5">{children}</div>
    </section>
  );
}

function Grid({ children, cols = 2 }: { children: React.ReactNode; cols?: number }) {
  return <div className={`grid gap-3.5 sm:grid-cols-${cols === 3 ? '3' : '2'}`}>{children}</div>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="hd">{label}</span>
      {children}
      {hint && <span className="text-[11.5px] text-[color:var(--color-muted)]">{hint}</span>}
    </label>
  );
}

function Toggle({
  label, hint, checked, onChange,
}: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
             className="mt-0.5 h-4 w-4 accent-[color:var(--color-accent)]" />
      <span>
        <span className="block text-[13.5px] font-medium">{label}</span>
        {hint && <span className="block text-[11.5px] text-[color:var(--color-muted)]">{hint}</span>}
      </span>
    </label>
  );
}
