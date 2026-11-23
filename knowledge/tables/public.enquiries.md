---
id: tables/public.enquiries
type: table
title: enquiries
summary: Buyer leads of a tenant (callback, site visit, unit enquiry); inserted only by the service-role /api/enquiries route.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.enquiries]
depends_on: [modules/db-functions, tables/public.companies, tables/public.projects, tables/public.units, tables/public.submission_events]
used_by: [modules/api-public, modules/api-admin, modules/admin-company, modules/platform-console, flows/unit-enquiry]
updated: 2026-11-23
---

# enquiries

## Purpose
A tenant's buyer contacts. Row type `Enquiry`. Not to be confused with
[saas_leads](public.saas_leads.md) (our own prospects).

## Notable columns
- `kind` (enum `enquiry_kind`): `callback`, `site_visit`, `unit_enquiry`.
- `name`, `phone` (not null), `job_title`, `preferred_date`, `preferred_dates` (jsonb),
  `preferred_time_slot` (enum `time_slot`), `note`.
- `project_id`, `unit_id` optional — a company-level callback has neither.

## Relationships
- `company_id` → companies CASCADE; `project_id` → projects SET NULL; `unit_id` → units SET NULL
  (the lead survives deletion of the inventory it was about).
- Indexes on `(company_id, created_at desc)` and `project_id`; `unit_id` is not indexed.

## Access
- anon: **no policy at all, deliberately** — never add an anon INSERT. Public writes go through
  `/api/enquiries` (service role, field validation, per-IP HMAC rate limit counted in
  `submission_events`). Turnstile is not verified server-side.
- authenticated: SELECT staff OR (`project_id` set AND `can_read_project`) OR (`project_id` null
  AND own company); UPDATE staff OR own company (no code uses it). No DELETE policy.
- service role: insert (`/api/enquiries`) and delete (`DELETE /api/admin/enquiries/[id]`).
  The delete route checks only "active member of the same company or staff" — not project rank —
  so a viewer of one project can delete enquiries of any project in the company
  (`web/app/api/admin/enquiries/[id]/route.ts:46`).

## Triggers
- None (no company inheritance: `/api/enquiries` resolves and writes `company_id` itself).

## Written by / read by
- Write: `app/api/enquiries/route.ts` (insert) — api-public; `app/api/admin/enquiries/[id]/route.ts`
  (delete) — api-admin.
- Read: `app/(admin)/admin/(dash)/enquiries/page.tsx` (admin-company), platform company page
  (platform-console).
