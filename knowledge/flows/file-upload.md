---
id: flows/file-upload
type: flow
title: Uploading a file
summary: FileUpload asks /api/storage/upload-url for a signed URL under the caller's company prefix, the browser uploads straight to Supabase, and the caller stores a cache-busted URL (or a bucket path for documents).
files: [web/components/admin/FileUpload.tsx, web/app/api/storage/upload-url/route.ts, web/lib/storage.ts, web/lib/image-dims.ts]
tables: [public.members, public.projects, public.floors, public.units, public.unit_images, public.project_documents, public.unit_documents]
depends_on: [modules/uploads, modules/api-public, modules/lib-supabase]
updated: 2026-11-23
---

# Uploading a file

## Steps
1. **Caller builds the path.** An admin form renders `<FileUpload bucket path …>` with a path from
   `lib/storage.ts`: e.g. `projectPath(companyId, projectId, fixedName('site-plan', file))`,
   `floorPath(…)`, `unitPath(…, uniqueName(file))`. `path` may be a function of the picked file.
   The first segment is always `companyId`.
2. **Pick / drop.** `FileUpload.upload(file)` checks `BUCKET_MIME[bucket]` and
   `BUCKET_MAX_BYTES[bucket]` client-side, then calls `onPicked(file)`. Plan uploaders
   (`ProjectFields` site plan, `structure/FloorList` floor plans) call `imageDims(file)` there to
   read the natural pixel size, which becomes `site_plan_width/height` or the floor's plan dims —
   the polygon coordinate space. (`FloorList.setPlanDims` rescales existing shapes when it changes.)
3. **Sign.** `POST /api/storage/upload-url` `{bucket, path, contentType}` with credentials.
   Route (`upload-url/route.ts`):
   - session `getUser()` → 401; own `members` row `is_active` → else 403 (an authenticated
     non-member gets nothing);
   - `isBucket` (four v2 buckets), `isSafePath` + `companyIdOf(path)` (UUID first segment),
     `BUCKET_MIME` on `contentType` → 400s;
   - non-staff: `path` must start with `{own company_id}/` → else 403. Staff: any company prefix.
   - service role `storage.from(bucket).createSignedUploadUrl(path, {upsert: true})`.
   - returns `{signedUrl, token, path, publicUrl}`; `publicUrl` is null for `documents`.
4. **Upload.** Browser client `storage.from(bucket).uploadToSignedUrl(path, token, file,
   {contentType, upsert: true})` — bytes go browser → Supabase (CSP `connect-src
   https://*.supabase.co`). The bucket's own `allowed_mime_types` / `file_size_limit` (baseline
   section 14) are the second check.
5. **Value.** Public bucket: `withCacheBust(publicUrl)` → `…?v={Date.now()}` (unless
   `cacheBust={false}` for unique paths). `documents`: the bucket path. `onUploaded(value)`.
6. **Persist.** The CALLER writes the value onto its row with the browser client under RLS
   (e.g. `projects.site_plan_image_url`, `floors` plan url, `unit_images`, `project_documents`,
   `unit_documents` — the latter three get `company_id` from `inherit_company_from_*` triggers).
   Until it saves, the row keeps pointing at the old object.

## Reading back
Public buckets: the stored public URL (anon read via `storage_v2_anon_read`, `next/image`
remote pattern). `documents`: only via `GET /api/docs/{id}` → 300 s signed URL, and only for a
published project of an active company ([document-download](document-download.md)).

## Failure cases and gotchas
- Any error resets the preview and shows the message; nothing is written to the database.
- Without the cache-bust a re-uploaded fixed path keeps serving stale bytes from browser/CDN —
  the cause of past "stretched" site plans.
- A fixed name whose extension changes (hero.png → hero.jpg) leaves the old object orphaned.
- Remove only clears the stored value; the object stays until the company is purged.
- Pre-multi-tenant NAVA files live at un-prefixed paths and keep working via their stored URLs.
