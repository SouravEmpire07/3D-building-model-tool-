---
id: tables/archive
type: table
title: archive and archive_private schemas (v1 data)
summary: The whole v1 data model, moved out of public when v2 shipped and kept for reference; v2 code must never read or write it.
files: [supabase/migrations/20261123000000_baseline.sql]
tables: [archive.admins, archive.callback_leads, archive.companies, archive.company_settings, archive.company_subscriptions, archive.landlords, archive.landmarks, archive.map_decorators, archive.plot_charges, archive.plot_documents, archive.plot_images, archive.plot_landlords, archive.plots, archive.project_documents, archive.projects, archive.saas_leads, archive.site_visit_bookings, archive.submission_events, archive.subscription_notices]
used_by: [tables/public.admins]
updated: 2026-11-23
---

# archive and archive_private schemas (v1 data)

## Purpose
When v2 replaced v1, v1's tables were moved from `public` to `archive` and v1's SECURITY DEFINER
helpers to `archive_private` (pre-baseline migration `20260903000002_v1_to_archive.sql`). The data
is kept for reference and possible migration of old tenants. v1 code lives in `archive/v1/` and
is not built. **v2 code must not query `archive.*`** — use the `public` tables. The one live
bridge is the [public.admins](public.admins.md) view for the old v1 login.

## Tables (19)
- `admins` — v1 admin accounts (`otp_bypass`, `company_id` null = super admin); FK to auth.users.
- `callback_leads` — v1 callback requests.
- `companies` — v1 tenants (slug up to 63 chars, same reserved list).
- `company_settings` — singleton (id = 1) logo settings from before multi-tenancy.
- `company_subscriptions` — v1 billing: trialing/active/past_due/suspended/canceled, `plan`,
  `included_projects` + `extra_projects`, `razorpay_*`, `deletion_due_at`.
- `landlords`, `plot_landlords` — v1 ownership (hex colour CHECK, same-company trigger).
- `landmarks` — v1 company landmarks.
- `map_decorators` — v1 map image overlays.
- `plots` — v1 inventory. `polygon_coordinates` stores y as Leaflet lat (origin BOTTOM-left):
  `y_svg = imageH - y_db` when migrating.
- `plot_charges`, `plot_documents`, `plot_images` — per-plot pricing lines, files, gallery.
- `projects`, `project_documents` — v1 projects and their documents.
- `saas_leads` — v1 marketing leads (new/contacted/closed).
- `site_visit_bookings` — v1 site-visit requests.
- `submission_events` — v1 rate-limit ledger (used by `check_submission_quota`).
- `subscription_notices` — which billing notices were sent (RLS on, no policies).

## Access (summary)
- RLS is enabled on every archive table. anon and authenticated hold full table grants and USAGE
  on `archive`, so RLS is the only barrier.
- anon (and authenticated) SELECT `USING (true)` on companies, company_settings, landmarks,
  map_decorators, plots, plot_charges, plot_documents, plot_images, project_documents;
  projects only where `is_published`. So v1 inventory and documents remain world-readable via
  the API if the `archive` schema is exposed to PostgREST.
- authenticated writes go through `archive_private.*` helpers (`is_admin`, `is_super_admin`,
  `admin_has_company_access`, `admin_can_access_project`, `admin_can_access_plot`), all keyed on
  an active `archive.admins` row — v2 members have none, so v2 users cannot write here.
- `archive.submission_events` and `archive.subscription_notices`: RLS on, no policies.
- `archive_private` schema: USAGE for service_role only.

## Triggers and functions
- Triggers: `companies_touch_updated`, `company_subscriptions_bookkeeping` + `_touch_updated`,
  `plot_landlords_company_check`, `plots_status_changed`, `plots_updated_at`,
  `projects_enforce_publish_allowance`, `projects_set_company`. Functions are listed in
  [db-functions](../modules/db-functions.md).
- Exception: `archive.rls_auto_enable()` is NOT dead — it backs the live `ensure_rls` event
  trigger that auto-enables RLS on every new `public` table. Don't drop it with the archive.

## Written by / read by
- Nothing in `web/`. v1 code in `archive/v1/` (e.g. `archive/v1/types/database.ts`).
