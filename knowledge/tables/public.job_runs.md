---
id: tables/public.job_runs
type: table
title: job_runs
summary: Log of background job executions (close_expired, sheet_matches, health); service-role only and not referenced by any code or migration in this repo.
files: [supabase/migrations/20261123000000_baseline.sql]
tables: [public.job_runs]
updated: 2026-11-23
---

# job_runs

## Purpose
One row per job run: `job`, `started_at`, `finished_at`, `outcome`, `detail`. It is in the live
schema but **no code in this repo touches it**, there is no row type in `web/types/db.ts`, and no
pre-baseline migration creates it. The job names (`close_expired`, `sheet_matches`) do not match
anything in v2 — v2's own cron (`/api/cron/lifecycle`) logs to
[activity_log](public.activity_log.md) instead. Most likely owned by another app on the same
Supabase project; ask before changing or dropping it.

## Notable columns
- `job` — CHECK `close_expired`, `sheet_matches`, `health`.
- `outcome` — CHECK `ok`, `failed`. `detail` jsonb object.

## Relationships
- None. Index `job_runs_job_idx` on `(job, started_at desc)`.

## Access
- Grants to `service_role` only; RLS on with **no policies**: service role only.

## Triggers
- None.

## Written by / read by
- Nothing in this repo.
