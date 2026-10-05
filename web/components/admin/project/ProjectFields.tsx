'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import { deriveGeoBounds } from '@/lib/geo';
import { imageDims } from '@/lib/image-dims';
import { BUCKETS, fixedName, projectPath, uniqueName } from '@/lib/storage';
import { RESERVED_PROJECT_SLUGS } from '@/lib/tenant';
import FileUpload from '@/components/admin/FileUpload';
import GeoTagButton from '@/components/admin/GeoTagButton';
import type { Polygon, Project } from '@/types/db';
import LocationField from './LocationField';
import { isPlotted } from './layers';
import { sayError } from './errors';

/**
 * The project's own fields, one layer at a time.
 *
 * This replaces the single settings form that used to sit at the bottom of the
 * manage page holding location, artwork, pricing and publishing all at once.
 * Same writes, same rules — but a layer only ever renders, and only ever
 * SAVES, the fields it owns. That matters: a save from the pricing layer must
 * not quietly rewrite the map placement someone else corrected a minute ago.
 *
 * Two save models, and each section says which it is:
 *   · text fields collect and save on a button;
 *   · an upload and the publish switch write the moment they happen, because
 *     the file is already in storage / the site is already meant to change,
 *     and leaving the row pointing at the old value until someone presses a
 *     button is how a project ends up with an orphaned site plan.
 */

export type Section =
  | 'details' | 'location' | 'site-plan' | 'numbering' | 'pricing' | 'media';

interface Props {
  project: Project;
  section: Section;
  canEdit: boolean;
  /** The host this company's public site is served from. */
  tenantHost: string;
  maptilerKey: string;
  /**
   * How many polygons are drawn on the SITE PLAN (floor_id null). Replacing the
   * image rescales every one of them, so the count is named before they do it.
   */
  sitePlanShapes?: number;
}

/**
 * The inverse of `deriveGeoBounds`' longitude step: how many metres wide the
 * placed box actually is. Null until it has been placed at all.
 */
function placedWidthMetres(project: Project): number | null {
  const b = project.geo_bounds;
  if (!b || project.latitude == null) return null;
  const m = (b.east - b.west) * 111_320 * Math.cos((Number(project.latitude) * Math.PI) / 180);
  return m > 0 ? Math.round(m) : null;
}

function slugify(v: string) {
  return v.toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

export default function ProjectFields({
  project, section, canEdit, tenantHost, maptilerKey, sitePlanShapes = 0,
}: Props) {
  const router = useRouter();
  const plots = isPlotted(project);

  const [name, setName] = useState(project.name);
  const [slug, setSlug] = useState(project.slug);
  const [description, setDescription] = useState(project.description ?? '');
  const [rera, setRera] = useState(project.rera_number ?? '');

  const [lat, setLat] = useState(project.latitude?.toString() ?? '');
  const [lng, setLng] = useState(project.longitude?.toString() ?? '');
  // How wide the plan currently sits on the ground, read back out of the box it
  // was placed in — so the field states the truth rather than a default that
  // silently disagrees with the placement on screen.
  const [metres, setMetres] = useState(() => String(placedWidthMetres(project) ?? 300));
  const [redoGeo, setRedoGeo] = useState(false);

  const [planW, setPlanW] = useState(project.site_plan_width?.toString() ?? '');
  const [planH, setPlanH] = useState(project.site_plan_height?.toString() ?? '');
  const [sitePlan, setSitePlan] = useState(project.site_plan_image_url);

  const [pattern, setPattern] = useState(project.identifier_pattern);

  const [rate, setRate] = useState(project.base_rate_per_sqft?.toString() ?? '');
  const [rise, setRise] = useState(project.floor_rise_per_sqft?.toString() ?? '0');
  const [riseFrom, setRiseFrom] = useState(project.floor_rise_from_level?.toString() ?? '0');

  const [hero, setHero] = useState(project.hero_image_url);
  const [thumb, setThumb] = useState(project.thumbnail_url);
  const [brochure, setBrochure] = useState(project.brochure_url);

  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * The pixel size of a plan that has been chosen but has not finished
   * uploading yet. Kept out of state on purpose: it is not rendered, and it
   * must survive the re-render the upload's own progress causes.
   */
  const picked = useRef<{ width: number; height: number } | null>(null);

  /**
   * A surface image's natural pixel size IS its polygon coordinate space, so
   * replacing the site plan with a differently-sized file moves every shape
   * drawn on it unless they are scaled with it. Only shapes with `floor_id`
   * null live on the site plan; a floor's shapes belong to that floor's own
   * image and are rescaled where that image is replaced.
   */
  async function rescaleSiteShapes(w: number, h: number) {
    const oldW = project.site_plan_width;
    const oldH = project.site_plan_height;
    if (!oldW || !oldH || (oldW === w && oldH === h)) return;

    const db = createBrowserClient();
    const { data: unitRows } = await db
      .from('units').select('id').eq('project_id', project.id).limit(5000);
    const ids = new Set((unitRows ?? []).map((u) => u.id));
    if (ids.size === 0) return;

    // unit_shapes has no project_id, so it is fetched per company and narrowed
    // here — the same shape this codebase already uses in getProjectBundle.
    const { data: shapeRows } = await db
      .from('unit_shapes')
      .select('id,unit_id,polygon')
      .eq('company_id', project.company_id)
      .is('floor_id', null)
      .limit(10000);

    const sx = w / oldW;
    const sy = h / oldH;
    const mine = (shapeRows ?? []).filter((s) => ids.has(s.unit_id));

    // Chunked rather than one Promise.all: a plotted project can carry several
    // hundred shapes and the browser would open a connection for each.
    for (let i = 0; i < mine.length; i += 20) {
      await Promise.all(mine.slice(i, i + 20).map((row) => {
        const moved = (row.polygon as Polygon).map(
          ([x, y]) => [Math.round(x * sx), Math.round(y * sy)] as [number, number],
        );
        return db.from('unit_shapes').update({ polygon: moved }).eq('id', row.id);
      }));
    }
  }

  async function write(patch: Partial<Project>, note = true) {
    setBusy(true);
    setError(null);
    const db = createBrowserClient();
    const { error: e } = await db.from('projects').update(patch).eq('id', project.id);
    setBusy(false);
    if (e) { setError(sayError(e)); return false; }
    if (note) { setSaved(true); window.setTimeout(() => setSaved(false), 2400); }
    router.refresh();
    return true;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (section === 'details') {
      const s = slug.trim() || slugify(name);
      if (!name.trim()) { setError('Give the project a name.'); return; }
      if ((RESERVED_PROJECT_SLUGS as readonly string[]).includes(s)) {
        setError(`“${s}” is reserved — that address is already a page on your site.`);
        return;
      }
      await write({
        name: name.trim(),
        slug: s,
        description: description.trim() || null,
        rera_number: rera.trim() || null,
      });
      return;
    }

    if (section === 'location') {
      const latN = lat.trim() ? Number(lat) : null;
      const lngN = lng.trim() ? Number(lng) : null;
      const w = Number(planW) || project.site_plan_width;
      const h = Number(planH) || project.site_plan_height;
      /**
       * Georeference as soon as there is a location AND a canvas to project —
       * without geo_bounds nothing can be placed on the map. But a box that has
       * already been PINNED by hand is more accurate than anything derived from
       * a metres-wide guess, so saving this must never silently replace it.
       */
      const canDerive = latN != null && lngN != null && w && h && Number(metres) > 0;
      const geo =
        canDerive && (!project.geo_bounds || redoGeo)
          ? deriveGeoBounds(latN, lngN, w, h, Number(metres))
          : undefined;
      await write({
        latitude: latN,
        longitude: lngN,
        ...(geo ? { geo_bounds: geo } : {}),
      });
      setRedoGeo(false);
      return;
    }

    if (section === 'site-plan') {
      await write({
        site_plan_width: Number(planW) || null,
        site_plan_height: Number(planH) || null,
      });
      return;
    }

    if (section === 'numbering') {
      await write({ identifier_pattern: pattern.trim() || '{number}' });
      return;
    }

    if (section === 'pricing') {
      await write({
        base_rate_per_sqft: rate.trim() ? Number(rate) : null,
        floor_rise_per_sqft: Number(rise) || 0,
        floor_rise_from_level: Number(riseFrom) || 0,
      });
    }
  }

  const readOnly = !canEdit;

  /* ── details ──────────────────────────────────────────────────────────── */
  if (section === 'details') {
    return (
      <Form onSubmit={save} busy={busy} saved={saved} error={error} canEdit={canEdit}>
        <label className="flex flex-col gap-1.5">
          <span className="pj-label">Project name</span>
          <input className="pj-field max-w-[420px]" value={name} disabled={readOnly}
                 onChange={(e) => setName(e.target.value)} />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="pj-label">Address on your site</span>
          <input className="pj-field pj-num max-w-[420px]" value={slug} disabled={readOnly}
                 onChange={(e) => setSlug(slugify(e.target.value))} />
          <span className="pj-well mt-0.5 self-start rounded px-2.5 py-1.5">
            <span className="pj-num pj-micro break-all">
              {tenantHost}/<span className="text-[color:var(--pj-ink)]">{slug || 'project'}</span>
            </span>
          </span>
          <span className="pj-hint">Changing this breaks any link already shared.</span>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="pj-label">Description</span>
          <textarea className="pj-field" rows={3} value={description} disabled={readOnly}
                    onChange={(e) => setDescription(e.target.value)} />
        </label>

        <label className="flex max-w-[320px] flex-col gap-1.5">
          <span className="pj-label">RERA number</span>
          <input className="pj-field pj-num" value={rera} disabled={readOnly}
                 onChange={(e) => setRera(e.target.value)} />
        </label>
      </Form>
    );
  }

  /* ── location ─────────────────────────────────────────────────────────── */
  if (section === 'location') {
    const canPin = Boolean(project.site_plan_image_url ?? project.map_overlay_image_url);
    return (
      <Form onSubmit={save} busy={busy} saved={saved} error={error} canEdit={canEdit}>
        <LocationField
          lat={lat}
          lng={lng}
          onChange={(a, b) => { setLat(a); setLng(b); }}
          maptilerKey={maptilerKey}
        />

        <div className="border-t border-[color:var(--pj-line-soft)] pt-5">
          <h3 className="pj-h3">The plan on the map</h3>
          <p className="pj-hint mt-1">
            Lays the site plan artwork over the real ground so buyers see it on the public
            map. The plan viewer works without it.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-3">
            <label className="flex flex-col gap-1.5">
              <span className="pj-label">Site width (metres)</span>
              <input className="pj-field pj-num w-[132px]" inputMode="numeric" value={metres}
                     disabled={readOnly} onChange={(e) => setMetres(e.target.value)} />
            </label>
            <div className="flex flex-col gap-1.5">
              <GeoTagButton
                project={project}
                maptilerKey={maptilerKey}
                className="pj-btn pj-btn-ghost"
              />
            </div>
          </div>
          {/* The button already says Pin to map / Adjust map placement, so the
              only state that still needs a word is the one where it is dead. */}
          {!canPin && (
            <p className="pj-hint mt-2">
              <Link href={`/admin/projects/${project.id}?layer=site-plan`} className="pj-link">
                Upload a site plan
              </Link>{' '}
              before placing it.
            </p>
          )}

          {project.geo_bounds && canEdit && (
            <label className="mt-3 flex items-start gap-2.5">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={redoGeo}
                     onChange={(e) => setRedoGeo(e.target.checked)} />
              <span>
                <span className="block text-[13px] font-medium">Re-derive the placement from these numbers</span>
                <span className="pj-hint">Replaces the box you pinned by hand.</span>
              </span>
            </label>
          )}
        </div>
      </Form>
    );
  }

  /* ── site plan ────────────────────────────────────────────────────────── */
  if (section === 'site-plan') {
    return (
      <Form onSubmit={save} busy={busy} saved={saved} error={error} canEdit={canEdit}>
        {/* The consequence of replacing, said BEFORE the control that does it,
            and only when there is something to lose. */}
        {sitePlan && sitePlanShapes > 0 && (
          <p className="pj-meta max-w-[68ch]">
            {sitePlanShapes} {sitePlanShapes === 1 ? 'shape is' : 'shapes are'} drawn on this
            image. Replacing it with a different pixel size rescales{' '}
            {sitePlanShapes === 1 ? 'it' : 'them all'} to match.
          </p>
        )}

        <FileUpload
          bucket={BUCKETS.sitePlans}
          variant="image"
          label={plots ? 'Site plan — plots are drawn on this' : 'Site plan — towers are placed on this'}
          hint={
            planW && planH
              ? `Coordinate space: ${Number(planW).toLocaleString('en-IN')} × ${Number(planH).toLocaleString('en-IN')} px`
              : 'Its natural pixel size becomes the coordinate space'
          }
          disabled={readOnly}
          currentUrl={sitePlan}
          path={(file) => projectPath(project.company_id, project.id, fixedName('site-plan', file))}
          onPicked={async (file) => {
            // The natural size IS the polygon coordinate space. Measure it
            // rather than trusting whatever is in the boxes. Held until the
            // upload actually lands — rescaling shapes onto an image that
            // failed to arrive would move every plot for nothing.
            const dims = await imageDims(file);
            if (dims) picked.current = dims;
          }}
          onUploaded={async (url) => {
            setSitePlan(url);
            const dims = picked.current;
            picked.current = null;
            if (!dims) { void write({ site_plan_image_url: url }); return; }
            setPlanW(String(dims.width));
            setPlanH(String(dims.height));
            await rescaleSiteShapes(dims.width, dims.height);
            void write({
              site_plan_image_url: url,
              site_plan_width: dims.width,
              site_plan_height: dims.height,
            });
          }}
          onRemove={() => { setSitePlan(null); void write({ site_plan_image_url: null }); }}
        />

        <div className="flex flex-wrap items-end gap-x-5 gap-y-3 border-t border-[color:var(--pj-line-soft)] pt-5">
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Width (px)</span>
            <input className="pj-field pj-num w-[120px]" inputMode="numeric" value={planW}
                   disabled={readOnly} onChange={(e) => setPlanW(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Height (px)</span>
            <input className="pj-field pj-num w-[120px]" inputMode="numeric" value={planH}
                   disabled={readOnly} onChange={(e) => setPlanH(e.target.value)} />
          </label>
          <p className="pj-hint basis-full">Set from the image. Change only if you know better.</p>
        </div>
      </Form>
    );
  }

  /* ── numbering ────────────────────────────────────────────────────────── */
  if (section === 'numbering') {
    return (
      <Form onSubmit={save} busy={busy} saved={saved} error={error} canEdit={canEdit}>
        <label className="flex flex-col gap-1.5">
          <span className="pj-label">Identifier pattern</span>
          <input className="pj-field pj-num max-w-[320px]" value={pattern} disabled={readOnly}
                 onChange={(e) => setPattern(e.target.value)} />
          <span className="pj-hint">
            {'{block} {building} {floor} {number}'} — tokens for levels that don’t exist collapse away.
          </span>
        </label>
        <p className="pj-meta">
          This composes every {plots ? 'plot' : 'unit'}’s public address, so changing it
          renames them all.
        </p>
      </Form>
    );
  }

  /* ── pricing ──────────────────────────────────────────────────────────── */
  if (section === 'pricing') {
    return (
      <Form onSubmit={save} busy={busy} saved={saved} error={error} canEdit={canEdit} label="Save rate">
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Base rate (₹/ft²)</span>
            <input className="pj-field pj-num w-[140px]" inputMode="numeric" value={rate}
                   disabled={readOnly} placeholder="7400"
                   onChange={(e) => setRate(e.target.value)} />
          </label>
          {!plots && (
            <>
              <label className="flex flex-col gap-1.5">
                <span className="pj-label">Floor rise (₹/ft² per level)</span>
                <input className="pj-field pj-num w-[140px]" inputMode="numeric" value={rise}
                       disabled={readOnly} onChange={(e) => setRise(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="pj-label">Rise starts above level</span>
                <input className="pj-field pj-num w-[140px]" inputMode="numeric" value={riseFrom}
                       disabled={readOnly} onChange={(e) => setRiseFrom(e.target.value)} />
              </label>
            </>
          )}
        </div>
        <p className="pj-meta max-w-[68ch]">
          The base rate excludes premiums — corner, park-facing and the rest are charges
          below. Every {plots ? 'plot' : 'unit'} prices from it unless it overrides the rate.
        </p>
      </Form>
    );
  }

  /* ── media ────────────────────────────────────────────────────────────── */
  if (section === 'media') {
    return (
      <div className="flex max-w-[720px] flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <FileUpload
            bucket={BUCKETS.media}
            variant="image"
            label="Hero"
            hint="The wide photo at the top of the project page"
            disabled={readOnly}
            currentUrl={hero}
            path={(file) => projectPath(project.company_id, project.id, fixedName('hero', file))}
            onUploaded={(url) => { setHero(url); void write({ hero_image_url: url }); }}
            onRemove={() => { setHero(null); void write({ hero_image_url: null }); }}
          />
          <FileUpload
            bucket={BUCKETS.media}
            variant="image"
            label="Thumbnail"
            hint="Used on your landing page"
            disabled={readOnly}
            currentUrl={thumb}
            path={(file) => projectPath(project.company_id, project.id, fixedName('thumbnail', file))}
            onUploaded={(url) => { setThumb(url); void write({ thumbnail_url: url }); }}
            onRemove={() => { setThumb(null); void write({ thumbnail_url: null }); }}
          />
          <FileUpload
            bucket={BUCKETS.media}
            variant="file"
            label="Brochure (PDF)"
            accept="application/pdf"
            cacheBust={false}
            disabled={readOnly}
            currentUrl={brochure}
            path={(file) => projectPath(project.company_id, project.id, uniqueName(file))}
            onUploaded={(url) => { setBrochure(url); void write({ brochure_url: url }); }}
            onRemove={() => { setBrochure(null); void write({ brochure_url: null }); }}
          />
        </div>
        <Status busy={busy} saved={saved} error={error} idle="Uploads save on their own." />
      </div>
    );
  }

  // Publishing is its own panel — it owns the plan allowance, which is a
  // different kind of decision from a field on a form.
  return null;
}

/* ── shared shell ───────────────────────────────────────────────────────── */

function Form({
  onSubmit, busy, saved, error, canEdit, label = 'Save', children,
}: {
  onSubmit: (e: React.FormEvent) => void;
  busy: boolean; saved: boolean; error: string | null; canEdit: boolean;
  /** Named where a second Save sits on the same panel — Pricing has two. */
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="flex max-w-[720px] flex-col gap-5">
      {children}
      <div className="flex flex-wrap items-center gap-3 border-t border-[color:var(--pj-line)] pt-5">
        <button className={`pj-btn ${busy ? 'pj-busy' : ''}`} type="submit" disabled={busy || !canEdit}>
          {busy ? 'Saving' : label}
        </button>
        <Status busy={busy} saved={saved} error={error} />
      </div>
    </form>
  );
}

/** One line of type in the colour of its outcome. Never a banner, never a box. */
function Status({
  busy, saved, error, idle,
}: { busy: boolean; saved: boolean; error: string | null; idle?: string }) {
  if (error) {
    return <p role="status" className="pj-alert-t pj-open max-w-[68ch] text-[12.5px] font-medium">{error}</p>;
  }
  if (saved) return <p role="status" className="pj-act-t pj-open text-[12.5px] font-medium">Saved</p>;
  if (busy) return <p role="status" className="pj-meta text-[12.5px]">Saving…</p>;
  return idle ? <p className="pj-micro">{idle}</p> : null;
}
