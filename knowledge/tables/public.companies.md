---
id: tables/public.companies
type: table
title: companies
summary: One row per tenant; the slug IS the subdomain. Anon-readable branding and SEO fields, no billing data.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.companies]
depends_on: [modules/db-functions]
used_by: [modules/proxy-and-tenancy, modules/lib-supabase, modules/lib-auth, modules/admin-company, modules/admin-projects, modules/platform-console, modules/api-admin, modules/api-public, modules/public-site, modules/seo, flows/company-provisioning, flows/act-as-company, flows/public-page-render, flows/subscription-lifecycle]
updated: 2026-11-23
---

# companies

## Purpose
The tenant. Creating a row makes `{slug}.xploresft.com` live (wildcard DNS). Row type `Company`.
Billing lives in [company_subscriptions](public.company_subscriptions.md), never here, because
this table is anon-readable.

## Notable columns
- `slug` — unique; CHECK `companies_slug_format` (lowercase alnum + hyphen, up to 40 chars) and
  CHECK `companies_slug_reserved` (admin, www, api, app, mail, ftp, smtp, static, assets, cdn,
  booksft, xploresft, vercel) — must stay in sync with `RESERVED_COMPANY_SLUGS` in `web/lib/tenant.ts`.
- Branding: `logo_url`, `logo_white_url`, `sublogo_url`, `tagline`, `legal_name`.
- SEO/location: `locality`, `area`, `region`, `region_code`, `postal_code`, `keywords[]` —
  consumed by `tenantSeoFor()` in `web/lib/seo/site.ts`.

## Relationships
- Parent of nearly everything: projects, members, company_subscriptions, landmarks, landlords,
  enquiries, activity_log and every `company_id` column — all ON DELETE **CASCADE**.
  `saas_leads.converted_company_id` → SET NULL.
- Deleting a company is the hard purge: members rows cascade away, but their `auth.users` do not,
  so the callers (`/api/cron/lifecycle`, `DELETE /api/admin/companies/[id]`) delete those
  separately.

## Access
- anon: SELECT **`USING (true)`** — every company, including suspended/deleted ones (host →
  company resolution needs it; the paused-site gate is `company_is_active`, not RLS).
- authenticated: SELECT staff OR own company (`companies_member_read`); UPDATE staff OR
  `is_owner_of(id)` (`companies_owner_write`); ALL for staff (`companies_staff_all`). An
  authenticated user therefore sees fewer companies than anon does.
- service role: provisioning, rename and purge in the API routes.

## Triggers
- `companies_touch` → `updated_at`.

## Written by / read by
- Write: `POST /api/admin/companies` (insert, rollback deletes), `PATCH/DELETE
  /api/admin/companies/[id]` (api-admin); `/api/cron/lifecycle` purge (api-public);
  `components/admin/CompanyForm.tsx` owner edits (admin-company).
- Read: `web/proxy.ts`, `lib/company.ts` via `getCompanyBySlug` (proxy-and-tenancy),
  `lib/queries.ts` (lib-supabase), `lib/admin.ts` (lib-auth), admin projects pages
  (admin-projects), platform pages (platform-console), `/api/admin/act-as`,
  `/api/admin/saas-leads/[id]` (api-admin), `/api/enquiries` (api-public).
