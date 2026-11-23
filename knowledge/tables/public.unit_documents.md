---
id: tables/public.unit_documents
type: table
title: unit_documents
summary: Files attached to a single unit (sale deed, plan PDF); the files live in the private documents bucket and are served via /api/docs.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.unit_documents]
depends_on: [modules/db-functions, tables/public.units]
used_by: [modules/admin-inventory, modules/api-public, modules/public-site, modules/lib-supabase, flows/document-download, flows/file-upload]
updated: 2026-11-23
---

# unit_documents

## Purpose
Per-unit documents. Row type `UnitDocument`.

## Notable columns
- `display_name`, `file_url`. The file is in the PRIVATE `documents` bucket, so the stored URL is
  not directly fetchable; buyers go through `/api/docs/[id]` (service role, checks
  `project_is_public`, 302 to a short-lived signed URL).

## Relationships
- `unit_id` → units CASCADE; `company_id` → companies CASCADE.

## Access
- anon: SELECT when the unit's project passes `public.project_is_public` (rows only — the bucket
  has no anon read policy, deliberately).
- authenticated: SELECT with `can_read_project`; ALL with `can_write_project` (via the unit).
- service role: `/api/docs/[id]` reads the row and the unit.

## Triggers
- `unit_documents_company` (BEFORE INSERT/UPDATE) → `private.inherit_company_from_unit`.

## Written by / read by
- Write: `components/admin/UnitMedia.tsx` (insert/delete) — admin-inventory.
- Read: `lib/queries.ts` `getUnitDocuments` (lib-supabase → public-site unit page),
  `app/api/docs/[id]/route.ts` (api-public).
