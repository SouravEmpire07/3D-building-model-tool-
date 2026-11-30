'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import type { Project } from '@/types/db';
import type { LayerKey } from './layers';
import { sayError } from './errors';

/**
 * Going live — and the one place the plan allowance is charged.
 *
 * The cap used to sit on CREATION. It was moved (owner's call, Sep 2026) onto
 * `is_published`, and `private.enforce_project_limit()` moved with it, so a
 * client can build a project out in full and only meet the limit at the moment
 * it becomes revenue. That makes this panel responsible for two things a
 * segmented control cannot say on its own:
 *
 *  · WHERE THEY STAND, before they press anything — "2 of 5 published".
 *  · WHAT THE REFUSAL MEANS. The trigger raises a sentence that already names
 *    the cap and the count, so it is shown as written and followed by the two
 *    real ways out: unpublish another, or buy a bigger plan. Being at the limit
 *    is a commercial state, not a fault, and it must not read as one.
 *
 * The toggle is never pre-disabled by the cap. The count here is a read from a
 * moment ago; the database is the authority, and a client who has just
 * unpublished something else in another tab should be able to press it.
 */

export type PublishAllowance = {
  /** Published projects on this account right now, this one included. */
  used: number;
  /** null = no limit on the plan. */
  cap: number | null;
  /** True when the cap counts this project's kind alone, not every project. */
  perKind: boolean;
  kindLabel: string;
};

interface Props {
  project: Project;
  canEdit: boolean;
  tenantHost: string;
  allowance: PublishAllowance | null;
  /** Layers not finished yet, in setup order. */
  missing: { key: LayerKey; label: string }[];
  /** `/admin/projects/{id}` */
  base: string;
  /**
   * Managed office: only the Draft / Published control. The map view is never on
   * for an office and the residential setup layers do not apply to it.
   */
  siteOnly?: boolean;
  /** Called after a successful write (the office screen rebuilds the public pages). */
  afterWrite?: (projectId: string) => Promise<unknown>;
}

export default function PublishPanel({
  project, canEdit, tenantHost, allowance, missing, base, siteOnly = false, afterWrite,
}: Props) {
  const router = useRouter();

  const [published, setPublished] = useState(project.is_published);
  const [mapOn, setMapOn] = useState(project.map_view_enabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function write(patch: Partial<Project>) {
    setBusy(true);
    setError(null);
    const db = createBrowserClient();
    const { error: e } = await db.from('projects').update(patch).eq('id', project.id);
    setBusy(false);
    if (e) { setError(sayError(e)); return false; }
    // The change is saved: show it whatever happens next. A failed page rebuild (network, a deploy) only delays
    // the public site until its 5-minute refresh, so it must not leave this panel showing the old state.
    try {
      if (afterWrite) await afterWrite(project.id);
    } catch {
      /* the public pages catch up on their own refresh */
    }
    router.refresh();
    return true;
  }

  const scheme = tenantHost.startsWith('localhost') ? 'http' : 'https';
  const liveUrl = `${tenantHost}/${project.slug}`;

  // Whether the cap is already spent by OTHER projects — the thing that decides
  // if this one can go live at all.
  const others = allowance ? allowance.used - (project.is_published ? 1 : 0) : 0;
  const atCap = allowance?.cap != null && others >= allowance.cap;
  const what = allowance?.perKind
    ? `published ${allowance.kindLabel.toLowerCase()} project`
    : 'published project';

  return (
    <div className="flex max-w-[720px] flex-col gap-6">
      <div>
        <h3 className="pj-h3">Your site</h3>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="pj-seg" role="group" aria-label="Draft or published">
            {([false, true] as const).map((v) => (
              <button
                key={String(v)}
                type="button"
                className={`pj-seg-item ${v ? 'pj-seg-act' : ''}`}
                aria-pressed={published === v}
                disabled={!canEdit || busy}
                onClick={async () => {
                  if (published === v) return;
                  setPublished(v);
                  const ok = await write({ is_published: v });
                  if (!ok) setPublished(!v);
                }}
              >
                {v ? 'Published' : 'Draft'}
              </button>
            ))}
          </div>
          {published && (
            <a
              href={`${scheme}://${liveUrl}`}
              target="_blank"
              rel="noreferrer"
              className="pj-num pj-link text-[12.5px] break-all"
            >
              {liveUrl}
            </a>
          )}
        </div>

        {/* In per-kind mode the count is of THIS kind alone, so it has to say
            so — "3 of 5 published" against a whole-account plan and against an
            apartments-only plan are different facts. */}
        {allowance && (
          <p className="pj-num pj-meta mt-2.5">
            {allowance.cap == null
              ? `${allowance.used} published · no limit on this plan`
              : `${allowance.used} of ${allowance.cap} published`}
            {allowance.perKind && ` · ${allowance.kindLabel.toLowerCase()} only`}
          </p>
        )}

        {/* The refusal, or the standing position that will produce it. Both say
            the same two ways out, because there are only two. */}
        {error ? (
          <p role="status" className="pj-open mt-2.5 max-w-[68ch] text-[12.5px]">
            <span className="pj-alert-t font-semibold">{error}</span>{' '}
            <span className="pj-meta">
              Unpublish another project, or ask us to raise the limit.
            </span>
          </p>
        ) : atCap && !published ? (
          <p className="pj-meta mt-2.5 max-w-[68ch] text-[12.5px]">
            This account allows {allowance?.cap} {what}
            {allowance?.cap === 1 ? '' : 's'} and already has {others}. Unpublish another
            project, or ask us to raise the limit.
          </p>
        ) : busy ? (
          <p role="status" className="pj-meta mt-2.5 text-[12.5px]">Saving…</p>
        ) : null}
      </div>

      {!siteOnly && (
      <div className="border-t border-[color:var(--pj-line-soft)] pt-5">
        <h3 className="pj-h3">Map view</h3>
        <p className="pj-hint mt-1">The site plan overlay on the public map. The plan viewer is always on.</p>
        <div className="pj-seg mt-2.5" role="group" aria-label="Map view">
          {([true, false] as const).map((v) => (
            <button
              key={String(v)}
              type="button"
              className={`pj-seg-item ${v ? 'pj-seg-act' : ''}`}
              aria-pressed={mapOn === v}
              disabled={!canEdit || busy}
              onClick={async () => {
                if (mapOn === v) return;
                setMapOn(v);
                const ok = await write({ map_view_enabled: v });
                if (!ok) setMapOn(!v);
              }}
            >
              {v ? 'On' : 'Off'}
            </button>
          ))}
        </div>
      </div>
      )}

      {/* Not a gate. Publishing an unfinished project is allowed — a developer
          with a teaser page and no site plan yet is a normal customer. */}
      {!siteOnly && (
      <div className="border-t border-[color:var(--pj-line-soft)] pt-5">
        <h3 className="pj-h3">{missing.length === 0 ? 'Everything is set up' : 'Not set up yet'}</h3>
        {missing.length === 0 ? (
          <p className="pj-meta mt-1.5">Every layer is done.</p>
        ) : (
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {missing.map((m) => (
              <Link key={m.key} href={`${base}?layer=${m.key}`} className="pj-link pj-meta">
                {m.label}
              </Link>
            ))}
          </p>
        )}
      </div>
      )}
    </div>
  );
}
