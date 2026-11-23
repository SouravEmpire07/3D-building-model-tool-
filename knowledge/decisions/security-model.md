---
id: decisions/security-model
type: decision
title: Who may do what, and what enforces it
summary: Members only, password-only sign-in, per-project rank from private.project_rank, RLS on every table, service role only in API routes that re-check the caller.
files: [web/proxy.ts, web/lib/admin.ts, web/app/api/admin/]
tables: [public.members, public.project_members, public.projects, public.units]
depends_on: [modules/lib-auth, modules/db-functions]
updated: 2026-11-23
---

# Security model

## Who exists

- Only **members** (`public.members`, active) can sign in. Public sign-up is disabled; accounts are
  created by platform staff, with a password handed over once and `must_change_password` armed.
- Sign-in is email + password only. No second factor, no email at all (owner decision). The
  password is the only barrier, so the compensating controls (forced change, current-password check,
  staff-only resets) are load-bearing. Full rules: CLAUDE.md, "Security Invariants".

## Rank per project

`private.project_rank(project)` returns:

| Rank | Who | Helper true |
|---|---|---|
| 4 | platform staff, or the company's owner (`members.is_owner`) | all |
| 3 | `project_members.role = 'admin'` | `can_admin_project` |
| 2 | `editor` | `can_write_project` |
| 1 | `viewer` | `can_read_project`, `can_set_status` |
| 0 | anyone else | none |

`lib/admin.ts` `projectRank()` mirrors this for the UI. A viewer may change a unit's `status` and
nothing else: RLS lets rank 1 update `units`, and the `units_guard_viewer` trigger refuses any other
column (allow-list; skipped for changes made by other triggers).

## Layers of enforcement

1. `proxy.ts` `guardAdmin` — every `/admin/*` request needs an active member row; the
   `must_change_password` gate runs here.
2. RLS on every table (helpers are SECURITY DEFINER in the non-PostgREST `private` schema). Never
   `using (true)` for `authenticated`.
3. API routes (`/api/*` is outside the proxy) re-check the caller's member row before using the
   service-role client.
4. Anonymous visitors read only published projects of active companies (`public.project_is_public`).
   Ownership (`landlords`), enquiries and billing have no anon read policy.
