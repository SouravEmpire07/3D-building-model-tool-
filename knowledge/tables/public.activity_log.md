---
id: tables/public.activity_log
type: table
title: activity_log
summary: Audit trail rows (actor, entity, action, before/after); today written only by the lifecycle cron and read by nothing in the UI.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.activity_log]
depends_on: [tables/public.companies, tables/public.members]
used_by: [modules/api-public, flows/subscription-lifecycle]
updated: 2026-11-23
---

# activity_log

## Purpose
Generic audit log. Row type `ActivityLog`.

## Notable columns
- `company_id` (nullable), `actor_id`, `actor_email`, `is_staff`.
- `entity_type`, `entity_id`, `action` (e.g. `lifecycle.suspend`, `lifecycle.purge`),
  `before` / `after` jsonb.

## Relationships
- `company_id` → companies **CASCADE**, so a company's log disappears with it. The cron
  therefore writes the purge row with `company_id = null` and the company id in `entity_id`
  (`web/app/api/cron/lifecycle/route.ts` `log()`).
- `actor_id` → members SET NULL (not indexed).
- Indexes: `(company_id, created_at desc)`, `(entity_type, entity_id)`.

## Access
- anon: none.
- authenticated: SELECT staff OR `company_id = member_company()`. Rows with null company
  (purge records) are staff-only. No INSERT/UPDATE/DELETE policy.
- service role: the only writer.

## Triggers
- None.

## Written by / read by
- Write: `app/api/cron/lifecycle/route.ts` (suspend, soft-delete, purge events) — api-public.
- Read: nothing in `web/` yet.
