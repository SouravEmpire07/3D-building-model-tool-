---
id: tables/public.project_documents
type: table
title: project_documents
summary: Project-level documents (legal, layout, brochure, media) listed on /[project]/documents and downloaded through /api/docs.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.project_documents]
depends_on: [modules/db-functions, tables/public.projects]
used_by: [modules/admin-projects, modules/api-public, modules/public-site, modules/lib-supabase, flows/document-download, flows/file-upload]
updated: 2026-11-23
---

# project_documents

## Purpose
Row type `ProjectDocument`. Public list on `/[project]/documents`; the file itself is fetched
through `/api/docs/[id]` (service role, gated on `project_is_public`, 302 to a 300 s signed URL).

## Notable columns
- `category`, `kind` — free text in v2 (v1's CHECK lists for legal/layout/brochure/media and
  pdf/sheet/video/image/link were not carried over).
- `title`, `meta`, `file_url`, `display_order`.

## Relationships
- `project_id` → projects CASCADE; `company_id` → companies CASCADE.

## Access
- anon: SELECT when `public.project_is_public(project_id)`.
- authenticated: SELECT `can_read_project`; ALL `can_write_project`.
- Files in the private `documents` bucket have no anon storage policy — never add one.

## Triggers
- `project_documents_company` (BEFORE INSERT/UPDATE) → `private.inherit_company_from_project`.
- No `updated_at`, no touch trigger.

## Written by / read by
- Write: `components/admin/ProjectDocuments.tsx` (insert/delete) — admin-projects.
- Read: `lib/queries.ts` `getProjectDocuments` (lib-supabase → public-site documents page),
  `app/(admin)/admin/(dash)/projects/[id]/page.tsx` (admin-projects),
  `app/api/docs/[id]/route.ts` (api-public).
