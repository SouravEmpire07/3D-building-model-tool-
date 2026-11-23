---
id: tables/public.company_subscriptions
type: table
title: company_subscriptions
summary: One row per company holding the whole commercial deal — status, negotiated project/member caps, contract dates and amounts. Staff-write, own-company-read.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.company_subscriptions]
depends_on: [modules/db-functions, tables/public.companies]
used_by: [modules/platform-console, modules/api-admin, modules/api-public, modules/admin-shell, modules/admin-company, modules/lib-auth, modules/proxy-and-tenancy, tables/public.projects, tables/public.members, flows/subscription-lifecycle, flows/company-provisioning]
updated: 2026-11-23
---

# company_subscriptions

## Purpose
No plan catalogue — every limit and amount is negotiated per company. Row type
`CompanySubscription`. Its caps are enforced in DB triggers on `projects` and `members`.

## Notable columns
- `status` — CHECK allows only `active`, `suspended`, `deleted`. Lifecycle (run by
  `/api/cron/lifecycle`, not by a trigger): active → `expires_at` passes → suspended
  (`suspended_at`) → after `suspend_grace_days` (default 14) → deleted (`deleted_at`, soft) →
  30 days later hard purge (company row deleted).
- `project_limit_mode` `total` | `per_type`. `total` uses `max_projects` (null = unlimited);
  `per_type` uses `max_projects_by_kind` jsonb where a **missing kind = 0**. Only PUBLISHED
  projects count.
- `max_members` (null = unlimited) — counts ACTIVE company members.
- Contract: `contract_amount`, `contract_period` (monthly/annual/one_time), `per_project_amount`,
  `currency` (INR); invoicing: `billing_email`, `gstin`, `notes`.
- CLAUDE.md's "Subscription / Billing" section still names `trialing`/`past_due`, `plan`,
  `current_period_end`, `razorpay_*` — those exist only in `archive.company_subscriptions` (v1).

## Relationships
- `company_id` is the primary key and FK → companies CASCADE.
- A missing row means "no limits" (both enforce triggers return early) and "active" for
  `public.company_is_active`.

## Access
- anon: **no policy**. The public gate is `public.company_is_active()` (SECURITY DEFINER) so
  billing stays private.
- authenticated: SELECT staff OR `company_id = member_company()` (`subs_read`, any active member
  of the company, any rank); ALL staff only (`subs_staff_all`) — a company can never raise its own
  cap or un-suspend itself.
- service role: provisioning, PATCH by staff, the lifecycle cron.

## Triggers
- `company_subscriptions_touch` → `updated_at`. (v1's status-bookkeeping trigger is archive-only.)
- Read by `private.enforce_project_limit` and `private.enforce_member_limit`.

## Written by / read by
- Write: `POST /api/admin/companies` (insert), `PATCH /api/admin/companies/[id]` (update or
  insert) — api-admin; `/api/cron/lifecycle` (suspend / soft delete) — api-public.
- Read: `app/(admin)/admin/(dash)/layout.tsx` banner (admin-shell), company page (admin-company),
  `lib/limits.ts` (lib-auth), platform dashboard and company page (platform-console); indirectly
  by `lib/company.ts` `isCompanyActive` via the RPC (proxy-and-tenancy).
