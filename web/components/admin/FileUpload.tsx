'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';
import {
  BUCKET_MAX_BYTES, BUCKET_MIME, isPublicBucket, withCacheBust, type Bucket,
} from '@/lib/storage';

/**
 * The one upload control for every admin form.
 *
 * Flow: pick a file → POST /api/storage/upload-url (the server checks the
 * member is active and the path is inside their company) → upload straight
 * to Supabase against the signed URL → hand the caller the value to store.
 *
 * What the caller receives:
 *   public bucket  → the public URL, with `?v=<timestamp>` appended unless
 *                    `cacheBust` is false. Fixed paths NEED the bust: the URL
 *                    is otherwise identical after a re-upload and stale copies
 *                    keep serving.
 *   `documents`    → the bucket PATH. There is no public URL for a private
 *                    bucket; public pages open it through /api/docs/[id].
 *
 * Nothing is persisted here. The caller stores the value on its own row (and
 * the row keeps pointing at the old object until it saves), so a form can be
 * cancelled without leaving the database pointing at a file it never chose.
 */

interface Props {
  bucket: Bucket;
  /**
   * Full object path, `{companyId}/…`. Build it with the helpers in lib/storage.
   * Pass a function when the path depends on the picked file — its extension
   * (`fixedName('hero', file)`) or a unique name per upload (`uniqueName(file)`).
   */
  path: string | ((file: File) => string);
  label: string;
  /** Input accept filter. Defaults per bucket. */
  accept?: string;
  hint?: string;
  /** What is stored right now — a public URL, or a bucket path for `documents`. */
  currentUrl?: string | null;
  onUploaded: (value: string) => void;
  /**
   * The accepted File, before the upload starts. Callers that need something
   * only the file itself can answer — a plan image's natural pixel size, which
   * IS the polygon coordinate space — read it here.
   */
  onPicked?: (file: File) => void;
  /** When present, an uploaded file shows Remove. The storage object is left in place. */
  onRemove?: () => void;
  /** `image` shows a preview frame; `file` shows a name row. */
  variant?: 'image' | 'file';
  /** Append `?v=` to public URLs. Default true. Turn off only for unique paths. */
  cacheBust?: boolean;
  disabled?: boolean;
}

type Phase = 'idle' | 'signing' | 'uploading';

const DEFAULT_ACCEPT: Record<Bucket, string> = {
  'site-plans': 'image/png,image/jpeg,image/webp,application/pdf',
  'floor-plans': 'image/png,image/jpeg,image/webp',
  media: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,application/pdf',
  documents: 'application/pdf,image/png,image/jpeg,image/webp',
};

export default function FileUpload({
  bucket, path, label, accept, hint, currentUrl,
  onUploaded, onPicked, onRemove, variant = 'file', cacheBust = true, disabled = false,
}: Props) {
  const db = useMemo(() => createBrowserClient(), []);
  const inputRef = useRef<HTMLInputElement>(null);

  const [value, setValue] = useState<string | null>(currentUrl ?? null);
  const [preview, setPreview] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // The parent owns the truth; follow it when it resets or loads late.
  useEffect(() => { setValue(currentUrl ?? null); }, [currentUrl]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const busy = phase !== 'idle';
  const inert = busy || disabled;
  const isImage = variant === 'image';
  const publicBucket = isPublicBucket(bucket);
  const limitMb = Math.round(BUCKET_MAX_BYTES[bucket] / 1048576);

  async function upload(file: File) {
    setError(null);
    if (!BUCKET_MIME[bucket].test(file.type)) {
      setError(`That file type is not accepted here${file.type ? ` (${file.type})` : ''}.`);
      return;
    }
    if (file.size > BUCKET_MAX_BYTES[bucket]) {
      setError(`Too large — the limit is ${limitMb} MB.`);
      return;
    }

    onPicked?.(file);

    const objectPath = typeof path === 'function' ? path(file) : path;
    if (isImage) setPreview(URL.createObjectURL(file));

    try {
      setPhase('signing');
      const res = await fetch('/api/storage/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ bucket, path: objectPath, contentType: file.type }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string; token?: string; publicUrl?: string | null;
      };
      if (!res.ok || !json.token) throw new Error(json.error ?? 'Could not prepare the upload.');

      setPhase('uploading');
      const { error: upErr } = await db.storage
        .from(bucket)
        .uploadToSignedUrl(objectPath, json.token, file, { contentType: file.type, upsert: true });
      if (upErr) throw new Error(upErr.message || 'Upload failed.');

      const stored = json.publicUrl
        ? (cacheBust ? withCacheBust(json.publicUrl) : json.publicUrl)
        : objectPath;
      setValue(stored);
      onUploaded(stored);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setPhase('idle');
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function pick() {
    if (!inert) inputRef.current?.click();
  }

  function remove() {
    setValue(null);
    setPreview(null);
    setError(null);
    onRemove?.();
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (inert) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void upload(file);
  }

  const shown = preview ?? (publicBucket ? value : null);
  const fileName = value ? value.split('?')[0].split('/').pop() : null;

  /**
   * The dropzone's BORDER is the whole control — the fill is the page's own
   * ground — so it is drawn at the control-boundary weight (`--ca-line-strong`,
   * ≥3:1) rather than the hairline that separates rows. On ivory, a #ddd3c4
   * dashed outline on #fffaf5 is about 1.2:1 and simply is not there.
   */
  const frameBase =
    'relative overflow-hidden rounded-lg border transition ' +
    (dragOver
      ? 'border-[color:var(--color-accent)] bg-[color:var(--color-accent-bg)]'
      : 'border-dashed border-[color:var(--ca-line-strong,var(--color-faint))] '
        + 'bg-[color:var(--color-paper)] hover:border-[color:var(--color-ink)]') +
    (inert ? ' cursor-not-allowed opacity-60' : ' cursor-pointer');

  return (
    <div className="flex flex-col gap-1.5">
      <span className="hd">{label}</span>

      {isImage ? (
        <div
          role="button"
          tabIndex={inert ? -1 : 0}
          aria-busy={busy}
          aria-label={value ? `Replace ${label}` : `Upload ${label}`}
          onClick={pick}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}
          onDragOver={(e) => { e.preventDefault(); if (!inert) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={frameBase}
        >
          {shown ? (
            // Admin utility surface: a plain img keeps the preview exact and cheap.
            <img src={shown} alt="" className="block max-h-56 w-full object-contain" />
          ) : (
            <p className="px-4 py-8 text-center text-[13px] text-[color:var(--color-muted)]">
              Drop an image here, or click to choose
            </p>
          )}
          {busy && <Progress phase={phase} />}
        </div>
      ) : (
        <div
          aria-busy={busy}
          onDragOver={(e) => { e.preventDefault(); if (!inert) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={`${frameBase} flex min-h-[42px] items-center px-3 py-2`}
          onClick={pick}
        >
          {fileName ? (
            <span className="mono truncate text-[12.5px]">{fileName}</span>
          ) : (
            <span className="text-[13px] text-[color:var(--color-muted)]">
              Drop a file here, or click to choose
            </span>
          )}
          {busy && <Progress phase={phase} />}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-ghost" onClick={pick} disabled={inert}>
          {phase === 'signing' ? 'Preparing…' : phase === 'uploading' ? 'Uploading…' : value ? 'Replace' : 'Choose file'}
        </button>
        {value && publicBucket && (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[12.5px] font-medium underline underline-offset-2 hover:text-[color:var(--color-accent)]"
          >
            Open
          </a>
        )}
        {value && onRemove && (
          <button
            type="button"
            onClick={remove}
            disabled={inert}
            className="text-[12.5px] font-medium text-[color:var(--ca-alert,#9c2b16)] hover:underline disabled:opacity-50"
          >
            Remove
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={accept ?? DEFAULT_ACCEPT[bucket]}
        hidden
        disabled={inert}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }}
      />

      {hint && <span className="text-[11.5px] text-[color:var(--color-muted)]">{hint}</span>}
      {/* One line of type in the colour of its outcome. #ef4444 is a LOCKED
          inventory colour (booked) and must never double as UI chrome. */}
      {error && (
        <p role="status" className="text-[12.5px] font-medium text-[color:var(--ca-alert,#9c2b16)]">
          {error}
        </p>
      )}
    </div>
  );
}

/** Indeterminate bar — signed uploads expose no byte progress. */
function Progress({ phase }: { phase: Phase }) {
  return (
    <div className="absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-[color:var(--color-line-soft)]">
      <div
        className={`h-full bg-[color:var(--color-accent)] ${phase === 'uploading' ? 'w-2/3 animate-pulse' : 'w-1/4'}`}
      />
    </div>
  );
}
