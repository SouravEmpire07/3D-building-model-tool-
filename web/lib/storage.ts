/**
 * Storage layout for v2.
 *
 * Four buckets, and every object lives under `{companyId}/…`. That first path
 * segment is the tenant boundary: storage RLS and the upload-url route both
 * refuse anything outside the caller's own company (platform staff excepted).
 *
 * The three public buckets are read straight from their public URL. `documents`
 * is PRIVATE — a browser only ever sees a 300-second signed URL minted by
 * /api/docs/[id] after the owning project is confirmed published, and what a
 * row stores for a document is the bucket PATH, not a URL.
 */

export const BUCKETS = {
  /** Project site plans and the same-dimensions map-overlay cutout. */
  sitePlans: 'site-plans',
  /** Per-floor plan images and unit interior plans. */
  floorPlans: 'floor-plans',
  /** Project hero / thumbnail / tiles, unit gallery images, company logos. */
  media: 'media',
  /** PRIVATE. Project and unit documents. */
  documents: 'documents',
} as const;

export type Bucket = (typeof BUCKETS)[keyof typeof BUCKETS];

export const ALL_BUCKETS: readonly Bucket[] = [
  BUCKETS.sitePlans, BUCKETS.floorPlans, BUCKETS.media, BUCKETS.documents,
];

export const PUBLIC_BUCKETS: readonly Bucket[] = [
  BUCKETS.sitePlans, BUCKETS.floorPlans, BUCKETS.media,
];

export function isBucket(v: unknown): v is Bucket {
  return typeof v === 'string' && (ALL_BUCKETS as readonly string[]).includes(v);
}

export function isPublicBucket(b: Bucket): boolean {
  return PUBLIC_BUCKETS.includes(b);
}

/**
 * Content types each bucket accepts. The bucket's own `allowed_mime_types` is
 * the second line of defence; this one gives the browser a readable error
 * before any request is made.
 */
export const BUCKET_MIME: Record<Bucket, RegExp> = {
  'site-plans': /^(image\/(png|jpeg|webp)|application\/pdf)$/,
  'floor-plans': /^image\/(png|jpeg|webp)$/,
  // PDF here is for the public brochure (projects.brochure_url); confidential
  // PDFs belong in `documents`.
  media: /^(image\/(png|jpeg|webp|gif|svg\+xml)|application\/pdf)$/,
  documents: /^(application\/pdf|image\/(png|jpeg|webp))$/,
};

/** Size ceiling per bucket. Mirrors `storage.buckets.file_size_limit`. */
export const BUCKET_MAX_BYTES: Record<Bucket, number> = {
  'site-plans': 25 * 1024 * 1024,
  'floor-plans': 25 * 1024 * 1024,
  media: 25 * 1024 * 1024,
  documents: 50 * 1024 * 1024,
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** No traversal, no absolute paths, no characters outside the key alphabet. */
export function isSafePath(p: string): boolean {
  return (
    p.length > 0 &&
    p.length <= 256 &&
    !p.startsWith('/') &&
    !p.includes('..') &&
    !p.includes('//') &&
    !p.includes('\\') &&
    /^[A-Za-z0-9/._-]+$/.test(p)
  );
}

/** The company id a path is namespaced under, or null if it has no valid prefix. */
export function companyIdOf(path: string): string | null {
  const first = path.split('/')[0] ?? '';
  return UUID_RE.test(first) ? first : null;
}

export function publicUrl(bucket: Bucket, path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
}

/**
 * For objects re-uploaded to a FIXED path (site-plan.jpg, hero.jpg, …): the
 * URL never changes, so browsers and the CDN keep serving the old bytes unless
 * the stored URL carries a version. Any earlier query string is dropped first.
 */
export function withCacheBust(url: string): string {
  return `${url.split('?')[0]}?v=${Date.now()}`;
}

/**
 * Recovers the bucket path from a stored value, whether that value is already
 * a bare path, a public URL, or a public URL with a cache-bust suffix.
 */
export function storagePathOf(value: string, bucket: Bucket): string {
  const clean = value.split('?')[0];
  const marker = `/${bucket}/`;
  const i = clean.indexOf(marker);
  return i === -1 ? clean : clean.slice(i + marker.length);
}

// ── Path builders ─────────────────────────────────────────────────────────
// Fixed names (site-plan, hero, floor-plan…) overwrite in place and MUST be
// stored cache-busted. Anything that accumulates (gallery, documents) should
// use uniqueName() so uploads never clobber each other.

export function projectPath(companyId: string, projectId: string, name: string): string {
  return `${companyId}/projects/${projectId}/${name}`;
}

export function floorPath(companyId: string, projectId: string, floorId: string, name: string): string {
  return `${companyId}/projects/${projectId}/floors/${floorId}/${name}`;
}

export function unitPath(companyId: string, unitId: string, name: string): string {
  return `${companyId}/units/${unitId}/${name}`;
}

export function companyPath(companyId: string, name: string): string {
  return `${companyId}/company/${name}`;
}

/** Lower-case extension from a file name, falling back to its MIME subtype. */
export function extOf(file: { name: string; type: string }): string {
  const dot = file.name.lastIndexOf('.');
  const fromName = dot > -1 ? file.name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  if (fromName) return fromName === 'jpeg' ? 'jpg' : fromName.slice(0, 8);
  const sub = file.type.split('/')[1] ?? '';
  return sub.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
}

/** A fixed object name with the file's real extension: fixedName('hero', file) → 'hero.jpg'. */
export function fixedName(base: string, file: { name: string; type: string }): string {
  return `${base}.${extOf(file)}`;
}

/** A unique, safe object name for uploads that must NOT overwrite each other. */
export function uniqueName(file: { name: string; type: string }): string {
  const dot = file.name.lastIndexOf('.');
  const stem =
    (dot > -1 ? file.name.slice(0, dot) : file.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'file';
  return `${Date.now()}-${stem}.${extOf(file)}`;
}

// ── Lease documents (managed office, Phase 4) ─────────────────────────────────
// Deliberately NOT in BUCKETS / ALL_BUCKETS: the generic /api/storage/upload-url
// route signs with the service-role key for any listed bucket after checking only
// the company folder, which would let a viewer upload here. Lease documents are
// signed with the caller's own session; the bucket's storage policies allow only
// editors and above of the project in the path.

export const LEASE_DOCS_BUCKET = 'lease-documents';

/**
 * Every bucket holding a company's files, emptied when the company is deleted or purged. Lease documents are kept
 * out of ALL_BUCKETS (the upload allowlist) but not out of the purge: deleting a company must not leave its
 * private lease contracts behind with no row pointing at them.
 */
export const PURGE_BUCKETS: readonly string[] = [...ALL_BUCKETS, LEASE_DOCS_BUCKET];
export const LEASE_DOCS_MIME = /^(application\/pdf|image\/(png|jpeg|webp))$/;
export const LEASE_DOCS_MAX_BYTES = 50 * 1024 * 1024;

/** {companyId}/{projectId}/{leaseId}/{name} — the layout the storage policies parse. */
export function leaseDocPath(companyId: string, projectId: string, leaseId: string, name: string): string {
  return `${companyId}/${projectId}/${leaseId}/${name}`;
}
