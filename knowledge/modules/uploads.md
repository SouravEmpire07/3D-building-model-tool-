---
id: modules/uploads
type: module
title: Uploads and storage layout
summary: The four v2 buckets, tenant-prefixed path builders, the single FileUpload control, cache-busting, and in-browser image measurement.
pattern: old
files: [web/lib/storage.ts, web/lib/storage.test.ts, web/lib/business-day.ts, web/lib/business-day.test.ts, web/components/admin/FileUpload.tsx, web/lib/image-dims.ts]
depends_on: [modules/lib-supabase, modules/api-public]
used_by: [modules/admin-projects, modules/admin-structure, modules/admin-inventory, modules/api-admin, modules/api-public, flows/file-upload, flows/document-download, flows/create-and-publish-project, flows/structure-editing]
updated: 2026-12-01
---

# Uploads and storage layout

## Purpose
Every admin file goes browser → Supabase Storage directly, against a signed upload URL minted by
`POST /api/storage/upload-url` ([api-public](api-public.md)). No bytes pass through Next. End to
end: [file-upload](../flows/file-upload.md).

## Key files
- `lib/storage.ts`
  - `BUCKETS`: `site-plans` (site plans + same-size map-overlay cutout), `floor-plans` (floor
    plans, unit interior plans), `media` (hero/thumbnail/tiles, unit gallery, logos, public
    brochure PDF), `documents` (PRIVATE). `ALL_BUCKETS`, `PUBLIC_BUCKETS`, `isBucket`,
    `isPublicBucket`. `LEASE_DOCS_BUCKET` (`lease-documents`, office leases) is deliberately NOT in
    `ALL_BUCKETS` (the upload-url allowlist signs with the service role), but IS in `PURGE_BUCKETS`
    (`ALL_BUCKETS` + lease documents): company delete (`/api/admin/companies/[id]` DELETE) and the
    lifecycle purge (`/api/cron/lifecycle`) empty `{companyId}/…` in every bucket the company owns.
  - `BUCKET_MIME` regexes and `BUCKET_MAX_BYTES` (25 MB; documents 50 MB) — mirror the bucket rows
    in baseline section 14 (`allowed_mime_types`, `file_size_limit`).
  - `isSafePath` (≤256, no leading `/`, no `..`, `//`, `\`, charset `[A-Za-z0-9/._-]`),
    `companyIdOf(path)` (first segment must be a UUID).
  - Path builders, all `{companyId}/…`: `projectPath` → `projects/{pid}/{name}`, `floorPath` →
    `projects/{pid}/floors/{fid}/{name}`, `unitPath` → `units/{uid}/{name}`, `companyPath` →
    `company/{name}` (no callers). `fixedName('hero', file)` (overwrites in place),
    `uniqueName(file)` (`{Date.now()}-{slug}.{ext}`), `extOf`.
  - `publicUrl`, `withCacheBust(url)` (strip query, append `?v={Date.now()}`), `storagePathOf`
    (bare path / public URL / busted URL → bucket path; used by `/api/docs/[id]`).
- `lib/business-day.ts` — `businessToday()`: today as YYYY-MM-DD in Asia/Kolkata (`BUSINESS_TIME_ZONE`), the
  platform's business calendar (UTC is still yesterday until 05:30 IST). Used for lease dates (office editor, office
  model service) and the contract-expiry check on the create-company form; the database's
  `private.office_today()` uses the same zone.
- `components/admin/FileUpload.tsx` — the only caller of `/api/storage/upload-url`. Checks MIME and
  size client-side, calls `onPicked(file)` (where plan uploaders measure dims), POSTs
  `{bucket, path, contentType}`, then `createBrowserClient().storage.from(bucket)
  .uploadToSignedUrl(path, token, file, {upsert:true})`. Hands the caller: public bucket → the
  public URL, cache-busted unless `cacheBust={false}`; `documents` → the bucket PATH. Persists
  nothing; Remove clears the value but leaves the object.
- `lib/image-dims.ts` — `imageDims(file)` loads an object URL into `Image` and returns natural
  width/height, or null for non-images (e.g. PDF site plan). Used by `ProjectFields` (site plan)
  and `structure/FloorList` (floor plans): natural size IS the polygon coordinate space.

## Data access
Storage only; the caller writes the returned value onto its own row. Storage RLS
(`storage_v2_member_*` on `storage.objects`): authenticated INSERT/SELECT/UPDATE/DELETE in the four
v2 buckets when `is_staff()` or the first folder equals `member_company()`;
`storage_v2_anon_read` for the three public buckets. The upload itself uses the signed token, so
the route's check is what governs writes.

## Invariants and gotchas
- Every path must start with a company UUID — the route rejects anything else, and a non-staff
  member only under their own `company_id/`. Staff may write under any company id.
- Fixed paths MUST be stored cache-busted; `cacheBust={false}` is only for unique paths (callers:
  `ProjectFields` gallery, `UnitMedia` gallery).
- The route signs with `upsert: true`, so fixed names replace in place.
- Baseline section 14 also lists six v1 buckets (`brochures`, `plot-360`, `plot-docs`,
  `plot-gallery`, `project-media`, `thumbnails`; four anon-readable via `public_buckets_anon_read`).
  v2 code never writes them, and company delete / cron purge never clean them.
- Replacing a file leaves the old object if the name changed (extension change on a fixed name,
  or any unique name); nothing garbage-collects orphans except the whole-company purge.

## Entry points
Used by `components/admin/project/ProjectFields.tsx`, `ProjectDocuments.tsx`,
`structure/FloorList.tsx`, `UnitMedia.tsx`, `UnitRows.tsx`.
