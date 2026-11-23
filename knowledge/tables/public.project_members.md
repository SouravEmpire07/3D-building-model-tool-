---
id: tables/public.project_members
type: table
title: project_members
summary: Per-project role grants (viewer / editor / admin) for non-owner company members; the input to private.project_rank.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.project_members]
depends_on: [modules/db-functions, tables/public.projects, tables/public.members]
used_by: [modules/admin-company, modules/lib-auth, flows/team-and-roles]
updated: 2026-11-23
---

# project_members

## Purpose
Grants a member a role on one project. `private.project_rank` maps it to a rank: admin 3,
editor 2, viewer 1 (staff and the company owner get 4 without a row). `lib/admin.ts`
`projectRank()` mirrors the same mapping in TypeScript. Row type `ProjectMember`.

## Notable columns
- `role` (enum `project_role`, default `viewer`).
- `granted_by` → members SET NULL (who granted it).
- Composite primary key `(project_id, member_id)`; `project_members_member_idx` on `member_id`.

## Relationships
- `project_id` → projects CASCADE; `member_id` → members CASCADE.

## Access
- anon: none.
- authenticated: SELECT own grants (`member_id = auth.uid()`) OR `can_read_project`;
  ALL `can_admin_project(project_id)` (rank ≥ 3: project admin, owner, staff).
- No check that the member belongs to the project's company: a project admin who knew another
  tenant's member id could grant them a role (RLS hides other tenants' members, so the id is not
  discoverable through the API). No trigger guards this.

## Triggers
- None.

## Written by / read by
- Write: `components/admin/TeamManager.tsx` (upsert a role / delete for "none") — admin-company.
- Read: `app/(admin)/admin/(dash)/team/page.tsx` (admin-company), `lib/admin.ts` (lib-auth).
