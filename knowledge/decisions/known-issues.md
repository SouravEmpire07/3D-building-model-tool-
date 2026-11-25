---
id: decisions/known-issues
type: decision
title: Known issues and gaps
summary: Problems found in the existing app (Phase 0 survey, 23 Nov 2026) that are not fixed yet, with where they live.
files: [web/app/api/admin/invite/route.ts, web/components/site-plan/SitePlanViewer.tsx, supabase/seed/, web/app/api/enquiries/route.ts]
tables: [public.members, public.units, public.enquiries, public.projects, public.company_subscriptions]
depends_on: [modules/api-admin, modules/site-plan-viewer, decisions/migrations-baseline, decisions/security-model]
updated: 2026-11-25
---

# Known issues

Found while building this knowledge base. **Verified** = re-checked against code/baseline by the
lead; **reported** = found by a reader pass, plausible, not yet re-checked. Remove an entry in the
commit that fixes it.

## Security (fix first)

1. **Invite can capture another tenant's account — verified.** `api/admin/invite/route.ts:66-111`
   looks the email up across all auth users and upserts `members` with the inviter's `company_id`
   (and `is_owner: false`) even when the account belongs to another company or to platform staff.
   If the request carries `password` (the API accepts it; the UI does not send it), it also resets
   that account's password. Fix: refuse when an existing member row has a different `company_id`.
2. **Owner can clear their own forced password change — verified.** RLS `members_owner_manage`
   (`for all`, `is_owner_of(company_id)`) lets an owner update their own row from the browser,
   including `must_change_password = false`, skipping `/api/admin/change-password`.
3. **Admin API routes skip the `must_change_password` check — reported.** Only `owner-password`
   checks it; companies, members, invite and saas-leads routes do not (CLAUDE.md says all must).
4. **Any active member, viewers included, can delete enquiries — reported.**
   `api/admin/enquiries/[id]/route.ts` has no rank check.
5. **`/api/enquiries` does not check the subscription for company-wide enquiries, and the rate
   limit counts before inserting, so bursts can exceed it — reported.** (Project/unit ownership is
   checked since Phase 5 — `lib/enquiry-target.ts`.)
6. **Turnstile is not verified server-side anywhere.** `LeadForm` sends `captcha_token`;
   `/api/saas/lead` ignores it (and never returns the `rate_limited` error the form expects).

## Broken behaviour

7. **Residential realtime is off — verified.** `supabase_realtime` holds only `office_units` (Phase 6, owner's
   choice), yet `SitePlanViewer` subscribes to `units`. Residential public plans never update live and can be up to
   `revalidate` seconds stale (office edits revalidate their public pages; residential edits do not).
8. **"See it on the site plan" selects nothing — verified.** The unit page links to
   `/plan?unit=…` (`[identifier]/page.tsx:198`); `SitePlanViewer` never reads `unit`.
9. **Invite password is lost — reported.** `TeamManager.tsx` ignores the one-time password the
   invite route returns and tells the inviter to use "Forgot password", which no longer exists.
10. **Delete project silently does nothing for project admins — reported.** The button shows at
    rank ≥ 3 (`projects/[id]/page.tsx`), RLS `projects_owner_delete` allows rank 4 only; 0 rows,
    no error, the UI redirects as if deleted.
11. **Identifiers do not follow renames — reported.** `units.identifier` is recomposed only when
    a unit row is written; changing `identifier_pattern` or renaming a building/floor/block leaves
    old identifiers. A viewer's later status change on such a unit is then refused, because
    `units_before_write` recomposes the identifier before `units_guard_viewer` compares rows.
12. **Staff cannot open a draft project's documents — reported.** Admin links go through
    `/api/docs/[id]`, which serves published projects only.
13. **Unit identifiers containing `.` are unreachable — reported.** The proxy matcher skips dotted
    paths (`proxy.ts`).
14. **Replacing a site-plan image rescales unit shapes but not building footprints**
    (`components/admin/project/ProjectFields.tsx`, around lines 122–157).
15. **Floor plan rescale runs before the upload succeeds** and ignores per-row errors
    (`structure/FloorList.tsx`) — reported.
16. **Company page counts drafts against `max_projects`**, but the cap applies to published
    projects only (`company/page.tsx`) — reported.
16a. **Converting a SaaS lead fails at the database — verified.** `saas_leads_status_check`
    allows `new, contacted, qualified, won, lost`; the app writes `'converted'`
    (`api/admin/saas-leads/[id]/route.ts`, `platform/CreateCompany.tsx`, `types/db.ts`).

## Data and schema

17. **Migration history mismatch — verified.** See [migrations-baseline](migrations-baseline.md).
    Two branches built from the recorded history (`workspace-dev`, `phase0-baseline-check`) both
    ended in `MIGRATIONS_FAILED`.
17a. **Live auto-grants new `public` objects to `anon`/`authenticated` — verified.** `postgres`'s
    default privileges in `public` give every new table full read/write (and every new function
    execute) to `anon` and `authenticated`; current Supabase projects no longer do this. RLS is
    still forced on by `ensure_rls`, so this is defence in depth, not an open door. The baseline
    copies it so branches match live; tightening is an owner decision.
18. **Seed is stale.** `supabase/seed/demoappt_aster_grove.sql` inserts a column that was dropped.
19. **`units.status_changed_by` is never written** by any trigger or client — reported.
20. **Storage purge covers only the four v2 buckets**; the six v1 buckets are never cleaned — reported.
20a. **Policy gaps read from policy text, not tested — reported.** An editor's `projects` update
    does not pin `company_id`; `phases` has no `company_id` inheritance trigger and is read
    per company rather than per project; nothing checks that a member given a project role, or a
    landlord linked to a unit, belongs to the same company.
20b. **Tables with no code in this repo:** `ru_turns`, `job_runs`, `health_runs` (no row type, no
    reader/writer, no migration file). Unused by v2: `map_decorators`, `landlords`,
    `unit_landlords` (no reads or writes), `charge_overrides` (never written), `activity_log`
    (never read).
20c. **Missing indexes / retention:** `unit_shapes.company_id` (filtered by `getProjectBundle`),
    several foreign keys, `submission_events.ip_hash`; `submission_events` stores phone numbers and
    is never purged — reported.
20d. **`archive.rls_auto_enable` is still live:** it backs the `ensure_rls` event trigger that turns
    on RLS for every new table. Any clean-up of the `archive` schema must keep or move it.
21. **`public.admins` is a temporary shim view** over `archive.admins` for the deployed v1 login
    page (comment dated 2026-09-22). Remove when v1 is retired.

## Documentation drift

22. **Subscription statuses — verified.** `public.company_subscriptions.status` is
    `active | suspended | deleted`; `company_is_active` passes only `active`. The longer set
    (trialing/past_due/canceled) belongs to `archive.company_subscriptions`. Fixed in CLAUDE.md;
    `PausedSite.tsx` comment still repeats the old set.
23. Stale comments: `[company]/not-found.tsx:4-10` (renders no header/footer; unknown companies hit
    the root not-found), `[identifier]/page.tsx:102` (pages are `follow:false`), `lib/limits.ts:19`
    (points to a deleted migration), `UnitRows.tsx:23`, `StructureEditor.tsx:33`, saas_leads
    comments (a staff policy does exist), `queries.ts` (claims two tables missing from `Database`).
24. Dead code to remove (CLAUDE.md rule, separate change): `FloorWithCounts` (`lib/queries.ts`),
    `rate()` (`lib/format.ts`), `companyPath` (`lib/storage.ts`), the never-rendered "Working inside"
    strip in `PlatformNav` and "Inside now" ledger marker.
25. No `sitemap.ts` / `robots.ts`; `ProjectMap` is imported without a client-only `dynamic` wrapper
    (`map/page.tsx`).
