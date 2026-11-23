---
id: tables/public.members
type: table
title: members
summary: The only authenticated principals — one row per auth user; company_id null = platform staff, is_owner = company owner, must_change_password forces a reset.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.members]
depends_on: [modules/db-functions, tables/public.companies, tables/public.company_subscriptions]
used_by: [modules/proxy-and-tenancy, modules/lib-auth, modules/admin-shell, modules/admin-company, modules/platform-console, modules/api-admin, modules/api-public, tables/public.project_members, flows/admin-sign-in, flows/team-and-roles, flows/password-reset, flows/company-provisioning, flows/act-as-company]
updated: 2026-11-23
---

# members

## Purpose
Every RLS helper (`private.is_staff`, `member_company`, `is_owner_of`, `project_rank`) reads
this table. "Authenticated" is not "admin": every admin gate must find an ACTIVE row here.
Row type `Member`.

## Notable columns
- `id` = `auth.users.id` (FK, CASCADE when the auth user is deleted).
- `company_id` — **null = platform staff** (sees all companies, rank 4 everywhere).
- `is_owner` — company owner (rank 4 on every project of the company). CHECK
  `members_staff_not_owner`: staff cannot be owners.
- `is_active` — inactive rows fail every helper (all filter `is_active`).
- `must_change_password` — armed on every provisioned account and every reset; `proxy.ts`
  guardAdmin sends such a member to `/admin/change-password` only;
  `/api/admin/change-password` clears it. v1's `otp_bypass` column was dropped.

## Relationships
- `company_id` → companies CASCADE (a purge removes members, not their auth users).
- Referenced by `project_members.member_id` (CASCADE), `project_members.granted_by`,
  `activity_log.actor_id`, `units.status_changed_by` (all SET NULL).

## Access
- anon: none.
- authenticated: SELECT own row (`members_self_read`); SELECT staff OR same company
  (`members_company_read`); ALL staff OR `is_owner_of(company_id)` (`members_owner_manage`) —
  an owner can edit or delete any member row of their company, including flags like
  `is_owner` / `must_change_password`, but cannot create staff (null company fails `is_owner_of`).
- service role: all provisioning and password routes (`/api/admin/companies`, `/invite`,
  `/companies/[id]/members`, `/owner-password`, `/change-password`).

## Triggers
- `members_enforce_limit` (BEFORE INSERT/UPDATE OF is_active, company_id) →
  `private.enforce_member_limit`: for an active company member that is new / re-activated /
  moved, counts active members against `company_subscriptions.max_members` under an advisory
  lock; raises "Member limit reached". Staff and inactive rows skip it.
- `members_touch` → `updated_at`.

## Written by / read by
- Write (all service role, api-admin): `app/api/admin/companies/route.ts` (owner insert),
  `invite/route.ts` (upsert, `is_owner: false`, arms the flag), `companies/[id]/members/route.ts`
  (update), `companies/[id]/owner-password/route.ts` and `change-password/route.ts` (update).
- Read: `web/proxy.ts` (proxy-and-tenancy), `lib/admin.ts`, `lib/limits.ts` (lib-auth),
  `change-password/page.tsx` (admin-shell), company and team pages (admin-company), platform
  pages (platform-console), `/api/storage/upload-url` and `/api/cron/lifecycle` (api-public), and
  the caller check at the top of every admin API route.
