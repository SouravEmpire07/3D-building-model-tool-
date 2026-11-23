---
id: flows/document-download
type: flow
title: Document download
summary: A buyer opening a project or unit document — anon-listed rows, then /api/docs/[id] checks the project is public and 302s to a 300-second signed URL in the private documents bucket.
files:
  - web/app/(public)/[company]/[project]/documents/page.tsx
  - web/app/(public)/[company]/[project]/[identifier]/page.tsx
  - web/components/unit/DocumentList.tsx
  - web/lib/queries.ts
  - web/app/api/docs/[id]/route.ts
  - web/lib/storage.ts
tables:
  - public.project_documents
  - public.unit_documents
  - public.units
  - public.projects
depends_on:
  - modules/public-site
  - modules/api-public
  - modules/uploads
  - modules/db-functions
  - flows/file-upload
updated: 2026-11-23
---

# Document download

1. **List** — `[project]/documents/page.tsx` calls `getProjectDocuments(db, project.id)` with
   `createStaticClient()` (ordered by `display_order`); the unit page calls
   `getUnitDocuments(unit.id)` (untyped anon client, ordered by `created_at`). RLS:
   `project_documents_anon_read` = `project_is_public(project_id)`; `unit_documents_anon_read` =
   EXISTS unit whose project is public. Pages are ISR (`revalidate = 300`).
2. **Render** — `components/unit/DocumentList.tsx` (server). `projectDocumentItems` /
   `unitDocumentItems` map rows to `{id, title, meta, format, category}`; format is `kind` or the
   file extension. Groups by `category` (uncategorised first). Each row is a plain
   `<a href="/api/docs/{id}" target="_blank">` — the storage path never appears in the page.
3. **Click** — browser requests `/api/docs/{id}` on the tenant host; `/api/*` skips the proxy.
4. **Route** — `app/api/docs/[id]/route.ts` `GET` (`runtime = 'nodejs'`):
   - id must be a UUID, else 404.
   - Service-role client (bypasses RLS). Looks up `project_documents (file_url, project_id)`; if
     absent, `unit_documents (file_url, unit_id)` then `units.project_id`. Nothing found ⇒ 404.
   - **The gate:** RPC `project_is_public(p_project)` — published AND `company_is_active`. Not
     `true` ⇒ 404 (a paused tenant serves no documents even from old links).
   - `storage.from('documents').createSignedUrl(storagePathOf(file_url, 'documents'), 300)`.
     `storagePathOf` (`web/lib/storage.ts`) strips the query and everything up to `/documents/`.
     Failure ⇒ 500.
   - Response: `302` to the signed URL, `Cache-Control: no-store`.
5. **Storage** — bucket `documents` is `public = false` (50 MB, pdf/png/jpeg/webp). Storage policies
   give `authenticated` members access to their own `{company_id}/…` folder; there is NO anon policy,
   and there must never be one — this route is the only public read path.

## Not covered by this flow
- `projects.brochure_url` is a plain public URL (public `media` bucket per `web/lib/storage.ts`) linked directly
  from the project, documents and unit pages, with no gate beyond the page itself.
- Uploading documents: [file-upload](file-upload.md) (signed upload URL, path under `{companyId}/`).

## Failure cases
- Unpublished project or paused company ⇒ 404 JSON `{error:'Not found.'}`.
- Stored `file_url` not under `/documents/` ⇒ `storagePathOf` returns it unchanged, signing likely
  fails ⇒ 500.
- Signed URL expires after 300 s; reopening the `/api/docs` link mints a fresh one.
