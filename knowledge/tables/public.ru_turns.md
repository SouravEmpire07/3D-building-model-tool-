---
id: tables/public.ru_turns
type: table
title: ru_turns
summary: Telemetry for an LLM assistant's turns (outcome, model, tokens, timings); service-role only and unrelated to any code in this repo.
files: [supabase/migrations/20261123000000_baseline.sql]
tables: [public.ru_turns]
updated: 2026-11-23
---

# ru_turns

## Purpose
One row per assistant "turn": `outcome` (answered/refused/failed/stopped), `refusal` reason,
`provider`, `model`, `tools_offered`, `tool_calls`, `tokens_in/out`, `ms_first_text`, `ms_total`,
cap flags (`hit_step_cap`, `hit_token_cap`, `hit_time_limit`), `surface` (page/dock),
`attachment` (none/sheet/pdf/deck) and so on. There is **no AI feature in v2**: nothing in this
repo reads or writes it, no row type, no pre-baseline migration. It belongs to some other
application on the same Supabase project. Leave it alone unless the owner says otherwise.

## Notable columns
- `user_id` uuid (not null) — **no FK** to auth.users or members.
- Many CHECKs bound lengths and enumerations (e.g. `tool_calls` jsonb array ≤ 64 items).

## Relationships
- None. Indexes on `created_at desc` and `(user_id, created_at desc)`.

## Access
- Grants to `service_role` only; RLS on with **no policies**: service role only.

## Triggers
- None.

## Written by / read by
- Nothing in this repo.
