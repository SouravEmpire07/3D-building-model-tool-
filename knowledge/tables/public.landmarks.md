---
id: tables/public.landmarks
type: table
title: landmarks
summary: Company-wide points of interest (schools, metro, malls) shown with routes on every project map of the tenant.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.landmarks]
depends_on: [modules/db-functions, tables/public.companies]
used_by: [modules/admin-company, modules/project-map, modules/platform-console]
updated: 2026-11-23
---

# landmarks

## Purpose
Landmarks belong to the COMPANY, not a project: every project map of the tenant shows the same
set (`LandmarkLayer` pins + OSRM routes). Row type `Landmark`.

## Notable columns
- `latitude`, `longitude` (not null, real geo coordinates).
- `icon` (preset key), `custom_icon_url`, `image_url`.

## Relationships
- `company_id` → companies CASCADE. Index `landmarks_company_idx`.

## Access
- anon: SELECT when `public.company_is_active(company_id)` — tied to the company being active,
  not to any project being published.
- authenticated: SELECT staff OR own company; ALL staff OR `is_owner_of(company_id)` — only the
  company owner (not project admins/editors) may edit landmarks.

## Triggers
- None (no `updated_at`).

## Written by / read by
- Write: `components/admin/LandmarkManager.tsx` (insert/update/delete) — admin-company.
- Read: `app/(public)/[company]/[project]/map/page.tsx` (project-map),
  `app/(admin)/admin/(dash)/landmarks/page.tsx` (admin-company), platform company page
  (platform-console).
