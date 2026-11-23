---
id: flows/subscription-lifecycle
type: flow
title: Subscription lifecycle
summary: active → suspended (expiry or staff) → deleted (after grace) → purged (30 days); company_is_active gates the public site, and the admin shell shows a notice or a lock.
files: [web/app/api/cron/lifecycle/route.ts, web/vercel.json, web/app/api/admin/companies/[id]/route.ts, web/components/admin/platform/StatusControl.tsx, web/components/admin/platform/LifecycleClock.tsx, web/components/admin/platform/record.ts, web/lib/company.ts, web/components/admin/SubscriptionState.tsx]
tables: [public.company_subscriptions, public.companies, public.members, public.activity_log]
depends_on: [modules/api-public, modules/api-admin, modules/platform-console, modules/proxy-and-tenancy, modules/admin-shell, modules/public-site, modules/db-functions]
updated: 2026-11-23
---

# Subscription lifecycle

`company_subscriptions.status` is CHECK-constrained to `active | suspended | deleted`
(CLAUDE.md's trialing/past_due/canceled list is out of date). One row per company (PK
`company_id`, cascades from `companies`). RLS: `subs_read` (staff or own company), `subs_staff_all`
(staff write). Billing is manual: staff set status after invoicing.

## Clock
`active` —(`expires_at` passes)→ `suspended` —(`suspended_at + suspend_grace_days`, default 14)→
`deleted` (soft) —(`deleted_at + 30 days`)→ purged. `record.ts lifecycle()` projects these dates
for `LifecycleClock`; its `PURGE_AFTER_DAYS = 30` mirrors the cron constant.

## Steps
1. **Staff change** (any time): `StatusControl` → `PATCH /api/admin/companies/{id}` `{status}`
   (staff-only, service role). `active` clears `suspended_at`/`deleted_at`; `suspended` stamps
   `suspended_at` only on the transition; `deleted` keeps `suspended_at` (or now) and stamps
   `deleted_at` on the transition. `updated_at` also touched by trigger
   `company_subscriptions_touch`. Expiry/grace are edited in `RecordForm`.
2. **Cron** — Vercel calls `GET /api/cron/lifecycle` daily at 03:30 UTC (`web/vercel.json`) with
   `Authorization: Bearer $CRON_SECRET` (required in production; 500 if unset). Service role:
   - **suspend**: `update status='suspended', suspended_at=now where status='active' and
     expires_at <= now` → `activity_log` `lifecycle.suspend`.
   - **soft delete**: select suspended rows with `suspended_at`, filter in JS by per-row grace
     (PostgREST cannot compare column + interval), `update status='deleted', deleted_at=now
     where status='suspended' and company_id in (…)` → `lifecycle.soft_delete`.
   - **purge**: `status='deleted' and deleted_at <= now-30d`: read member ids, empty
     `{companyId}/…` in the four v2 buckets (abort this company on any storage error), delete
     `companies` (cascades everything incl. subscription and members), `auth.admin.deleteUser`
     each member, log `lifecycle.purge` with `company_id = null` so the log row survives.
   - Returns `{ok, ran_at, suspended[], soft_deleted[], purged[], errors[]}`. Each step filters on
     the status it moves OUT of, so reruns are idempotent.
3. **Public gate.** `app/(public)/[company]/layout.tsx` calls `isCompanyActive(id)`
   (`lib/company.ts`) → `rpc public.company_is_active(p_company)`: SECURITY DEFINER, anon-executable,
   `status = 'active'`, missing row ⇒ true. False → `<PausedSite>` for the whole tenant subtree.
   The JS wrapper is fail-open (error ⇒ active). Anon RLS on `projects` (`is_published AND
   company_is_active`) and `project_is_public` (documents, units, shapes…) hide data too, and
   `/api/docs/[id]` refuses.
4. **Admin shell.** `(dash)/layout.tsx` reads `status, expires_at, suspended_at, deleted_at` with
   the session client. `SubscriptionState.tsx`: `isPaused` = status ≠ active. Company members of a
   paused company get `SubscriptionLock` instead of page content (rail stays); staff keep the
   dashboard plus a "suspended/deleted, site offline" notice. When active with `expires_at` ≤ 21
   days away, everyone sees a "Contract ends" strip (urgent at ≤ 7).

## Failure cases and gotchas
- Restoring to `active` while `expires_at` is still past: the next cron run suspends it again.
  Move the expiry first.
- A suspended row with `suspended_at` null is never soft-deleted by the cron.
- Purge and the manual DELETE leave the six v1 buckets untouched.
- `lib/limits.ts` and `company_is_active` both treat a missing subscription as active/unlimited.
