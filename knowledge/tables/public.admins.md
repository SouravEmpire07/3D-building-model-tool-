---
id: tables/public.admins
type: table
title: admins (view)
summary: Temporary v1 compatibility VIEW over archive.admins so the old deployed v1 login keeps working; v2 code must not use it.
files: [supabase/migrations/20261123000000_baseline.sql]
tables: [public.admins]
depends_on: [tables/archive]
updated: 2026-11-23
---

# admins (view)

## Purpose
Not a table: `create view public.admins with (security_invoker=true)` selecting every column of
`archive.admins` (`id`, `email`, `full_name`, `is_active`, `created_at`, `otp_bypass`,
`company_id`). DB comment: "TEMP v1 compat shim (2026-09-22): the deployed v1 login page reads
admins without the archive schema. Drop once main is redeployed with a password-only login."
v2's equivalent is [members](public.members.md). No row type in `web/types/db.ts`.

## Notable columns
- `otp_bypass` — v1's two-step login flag. v2 deleted the OTP flow; do not revive it.
- `company_id` null meant v1 super admin.

## Relationships
- Reads `archive.admins` (whose `id` → auth.users CASCADE, `company_id` → archive.companies
  SET NULL). See [archive](archive.md).

## Access
- `security_invoker` means the caller's rights on `archive.admins` apply. Grants on the view are
  full DML for anon and authenticated, but `archive.admins` has RLS with a single policy,
  `admins_self_select` (authenticated, `auth.uid() = id`). Net effect: an authenticated user can
  read their own v1 admin row; anon sees nothing; writes are refused by RLS (no write policies).

## Triggers
- None.

## Written by / read by
- Nothing in `web/`. Only the old v1 deployment. Drop it with a new migration when v1's login is
  retired (see [migrations baseline](../decisions/migrations-baseline.md)).
