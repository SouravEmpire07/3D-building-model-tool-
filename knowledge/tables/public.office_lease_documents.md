---
id: tables/public.office_lease_documents
type: table
title: office_lease_documents
summary: STAFF-ONLY lease paperwork (file path per lease). Served only through a staff route, never public.
files: [supabase/migrations/20261123111232_office_tables.sql, supabase/migrations/20261124141000_office_lease_documents_storage.sql, web/types/office.ts, web/server/office/services/office-leases.service.ts]
tables: [public.office_lease_documents]
depends_on: [modules/db-functions, modules/office, tables/public.office_leases]
used_by: [modules/office]
updated: 2026-12-01
---

# office_lease_documents

## Purpose
Documents attached to a lease. Unlike `unit_documents` (publicly downloadable), these stay staff-only.

## Notable columns
- `display_name`, `file_path` — path in the PRIVATE bucket `lease-documents`: `{company}/{project}/{lease}/{file}`.
  Storage policies (`lease_docs_select/insert/delete`) allow only `private.can_write_project` of the project parsed
  from the path (`private.lease_doc_project`); no anon policy. The bucket is deliberately NOT in `BUCKETS` /
  `ALL_BUCKETS` (the generic service-role upload route would bypass those policies).

## Relationships
- `lease_id` → office_leases CASCADE; `project_id` → projects CASCADE; `company_id` → companies CASCADE.

## Access
- anon: no grant and no policy, ever.
- authenticated: ALL with `private.can_write_project`.

## Triggers
- `office_lease_documents_a_ownership` (BEFORE INSERT/UPDATE) → `private.office_inherit_ownership`: copies `project_id`/`company_id` from the parent; a parent hidden by RLS is refused (42501).

## Written by / read by
- Write: `office-leases.repository.ts` — upload signed with the CALLER's session (`createSignedUploadUrl`), browser
  uploads directly, then the row; delete removes the object then the row.
- Read: `GET /api/admin/office-docs/[id]` — caller's session reads the row (RLS) and signs a 300 s link (storage
  policy); member row re-checked (active, no pending password change); everyone else gets 404.

## Review fixes (1 Dec 2026)
- Uploads and rows take the company and project from the LEASE (`leaseOwner`), never from the browser, and refuse a
  lease of another project; a recorded path must sit in `{company}/{project}/{lease}/`.
- Deleting a lease reads its document paths first and stops if that read fails (it used to answer "no files" and
  orphan them). A file already gone counts as removed; a file still there after the delete is a refusal.
- Deleting or purging a company also empties `lease-documents/{companyId}/` (`PURGE_BUCKETS`, see
  [uploads](../modules/uploads.md)).

