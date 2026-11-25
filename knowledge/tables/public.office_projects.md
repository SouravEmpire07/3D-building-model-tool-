---
id: tables/public.office_projects
type: table
title: office_projects
summary: "Compound-level settings of a managed-office project (one row per project): the site scale and amenities."
files: [supabase/migrations/20261123111232_office_tables.sql, supabase/migrations/20261124120000_office_editor_site.sql, web/types/office.ts]
tables: [public.office_projects]
depends_on: [modules/db-functions, modules/office, tables/public.projects]
used_by: [modules/office, flows/create-and-publish-project]
updated: 2026-11-24
---

# office_projects

## Purpose
Side table of `projects` for `kind = managed_office`. Created together with the project by `createOfficeProject`; a missing row means a broken project (the manage screen says so).

## Notable columns
- `site_m_per_px` (numeric, default 0.1, > 0) — metres per drawn pixel; the one scale number for the whole compound.
- `site_scale_calibrated` (boolean, default false) — true once the scale was set from two points or typed as a grid;
  false shows "a guess" in the editor (Manyata demo: false).
- `amenities` (text[]) — placeholder field (decision 26).

## Relationships
- `project_id` PK → projects CASCADE; `company_id` → companies CASCADE.

## Access
- anon: SELECT when `public.project_is_public(project_id)` (published project of an active company).
- authenticated: SELECT with `private.can_read_project`; INSERT/UPDATE/DELETE with `private.can_write_project`.
- Grants: anon SELECT only; authenticated SELECT/INSERT/UPDATE/DELETE; service_role ALL.

## Triggers
- `office_projects_a_ownership` (BEFORE INSERT/UPDATE) → `private.office_inherit_ownership`: copies `project_id`/`company_id` from the parent; a parent hidden by RLS is refused (42501).
- `office_projects_b_touch` (BEFORE UPDATE) → `private.touch_updated_at`.

## Written by / read by
- Write: `public.office_create_project` (called by `server/office/repositories/office-projects.repository.ts`), together with the `projects` row.
- Read: same repository → `projects/[id]/page.tsx` → `OfficeManage`.
- Write (Phase 3): `office_set_grid`, `office_set_scale`, `office_replace_site_image`, `office_import_site_image`
  via `office-editor.repository.ts`.
