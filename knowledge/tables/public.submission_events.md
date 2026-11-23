---
id: tables/public.submission_events
type: table
title: submission_events
summary: Abuse-guard ledger of public form submissions (hashed IP, phone) used for per-IP rate limiting; service role only.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.submission_events]
used_by: [modules/api-public, tables/public.enquiries, tables/public.saas_leads, flows/unit-enquiry]
updated: 2026-11-23
---

# submission_events

## Purpose
Each accepted public submission appends a row; the routes count recent rows per `ip_hash` to
rate-limit. Row type `SubmissionEvent`.

## Notable columns
- `kind` — free text (v1's CHECK is gone). Values written: the enquiry kind from `/api/enquiries`,
  `saas_lead` from `/api/saas/lead`.
- `ip_hash` (HMAC of the IP), `phone` (raw phone number), `device_id` (never written in v2).

## Relationships
- None.

## Access
- RLS **on with no policies** (anon and authenticated hold table grants but every row is
  filtered out) → effectively service role only, as the db.ts comment says.

## Triggers
- None. v1's `check_submission_quota` (per-phone/device caps + 30-day purge) was not ported.

## Gotchas
- The only index is `created_at desc`; the routes filter by `ip_hash` + `created_at`, so each
  check scans the recent window.
- Nothing purges old rows, and they hold phone numbers.

## Written by / read by
- `app/api/enquiries/route.ts` and `app/api/saas/lead/route.ts` (select count, then insert) —
  api-public.
