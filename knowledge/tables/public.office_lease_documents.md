---
id: tables/public.office_lease_documents
type: table
title: office_lease_documents
summary: STAFF-ONLY lease paperwork (file path per lease). Served only through a staff route, never public.
files: [supabase/migrations/20261123111232_office_tables.sql, web/types/office.ts]
tables: [public.office_lease_documents]
depends_on: [modules/db-functions, modules/office, tables/public.office_leases]
used_by: [modules/office]
updated: 2026-11-23
---

# office_lease_documents

## Purpose
Documents attached to a lease. Unlike `unit_documents` (publicly downloadable), these stay staff-only.

## Notable columns
- `display_name`, `file_path` (storage path, not a public URL).

## Relationships
- `lease_id` → office_leases CASCADE; `project_id` → projects CASCADE; `company_id` → companies CASCADE.

## Access
- anon: no grant and no policy, ever.
- authenticated: ALL with `private.can_write_project`.

## Triggers
- `office_lease_documents_a_ownership` (BEFORE INSERT/UPDATE) → `private.office_inherit_ownership`: copies `project_id`/`company_id` from the parent; a parent hidden by RLS is refused (42501).

## Written by / read by
- Nothing writes it yet (Phase 4; staff route `app/api/admin/office-docs/[id]` planned).
