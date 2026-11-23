---
id: tables/public.health_runs
type: table
title: health_runs
summary: Results of health-check runs (schedule / page / live); service-role only and not referenced by any code or migration in this repo.
files: [supabase/migrations/20261123000000_baseline.sql]
tables: [public.health_runs]
updated: 2026-11-23
---

# health_runs

## Purpose
A log of health checks: `ran_at`, `trigger`, `results`. It exists in the live database (so in the
baseline) but **nothing in this repo reads or writes it**, it has no row type in
`web/types/db.ts`, and it does not appear in `supabase/migrations/_pre_baseline/`. It was created
outside this repo's migrations — likely by another tool sharing the Supabase project. Treat it as
foreign: do not build on it or drop it without asking the owner.

## Notable columns
- `trigger` — CHECK `schedule`, `page`, `live`.
- `results` — jsonb, CHECK must be an object.

## Relationships
- None. Index `health_runs_ran_idx` on `ran_at desc`.

## Access
- Table grants go to `service_role` only (anon/authenticated have none), and RLS is on with
  **no policies**: service role only.

## Triggers
- None.

## Written by / read by
- Nothing in this repo. Related: [job_runs](public.job_runs.md) (its `job` CHECK includes `health`).
