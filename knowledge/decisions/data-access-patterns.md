---
id: decisions/data-access-patterns
type: decision
title: Three data-access patterns, and which one new code uses
summary: Residential code talks to Supabase from the browser (old); public pages and API routes read on the server; managed-office code goes screen → action → service → repository.
files: [web/lib/supabase/, web/app/api/]
depends_on: [modules/lib-supabase, decisions/security-model]
updated: 2026-11-23
---

# Data-access patterns

Every module header carries `pattern:`. There are three in the app (plus `none`).

## `old` — browser → Supabase, RLS is the only guard

Client components call `createBrowserClient()` and run `.from(...).insert/update/delete` directly
(about 53 files; the admin dashboard is built this way, with `components/admin/structure/useMutator.ts`
as the shared write helper). Authorisation is entirely row-level security keyed on the `private.*`
helpers (see [security-model](security-model.md)). Business rules live in database triggers
(identifier composition, price totals, viewer guard).

Status: **kept as is** (owner decision, 23 Nov 2026). It works and is protected by RLS, but it spreads
data access across components, so a change to a table means hunting through screens. Moving it to
the layered pattern is possible later as its own planned project; nothing new should copy it.

## `server` — server components and API routes

- Public pages are cacheable Server Components reading with `createStaticClient()` (anon key, RLS
  applies as `anon`).
- Auth-aware server reads and admin API routes use `createServerClient()` (cookie session).
- Writes the public may trigger (enquiries, marketing leads) and privileged admin actions go through
  API routes using the **service-role** client, which bypasses RLS — so those routes re-check the
  caller's own `members` row themselves (`/api/*` is outside the proxy matcher).

## `layered` — managed-office code only (from Phase 1)

```
client component ──calls──▶ server action  ('use server': who is calling, input shape)
                              │
                              ▼
                           service          (business rules; no Supabase calls)
                              │
                              ▼
                           repository       (the only code that queries Supabase for office data;
                              │              receives the request's client so RLS still applies)
                              ▼
                           Supabase (RLS stays on as a second lock)
```

- Folders: `web/server/office/{actions,services,repositories}/`; pure maths in `web/lib/office/`.
- The browser never queries office tables directly. One exception: the realtime status subscription.
- Public pages call services directly at build time with the anon client.
- Office screens do not reuse `useMutator` or other components that write directly.

Source: managed-office plan, decision 20 (`docs/managed-office/06-decisions-and-open-questions.md`).
