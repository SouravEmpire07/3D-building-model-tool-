---
id: tables/public.saas_leads
type: table
title: saas_leads
summary: Our own prospects from the marketing site (developers who might become tenants); staff-only, converted leads are kept.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.saas_leads]
depends_on: [tables/public.companies, tables/public.submission_events]
used_by: [modules/api-public, modules/api-admin, modules/platform-console, modules/marketing, flows/company-provisioning]
updated: 2026-11-23
---

# saas_leads

## Purpose
Leads for the SaaS business itself, captured by the marketing `LeadForm` → `/api/saas/lead`.
Not a tenant's buyers (that is [enquiries](public.enquiries.md)). Row type `SaasLead`.

## Notable columns
- `name`, `phone` (not null), `company_name`, `city`, `email` (needed to provision the owner on
  conversion), `notes`.
- `status` — DB CHECK allows `new`, `contacted`, `qualified`, `won`, `lost`.
  **Mismatch:** `web/types/db.ts:320` declares `new | contacted | won | lost | converted`, and
  conversion writes `status: 'converted'` (`web/components/admin/platform/CreateCompany.tsx:163`,
  `web/app/api/admin/saas-leads/[id]/route.ts:137`). Per the baseline that update violates
  `saas_leads_status_check`, so marking a lead converted fails at the database.
- `converted_company_id` — set when the lead became a tenant; converted leads are never deleted.

## Relationships
- `converted_company_id` → companies SET NULL.
- Indexes on `created_at desc` and `(status, created_at desc)`.

## Access
- anon: **no policy** — inserts go through `/api/saas/lead` (service role, per-IP rate limit via
  `submission_events`).
- authenticated: ALL for staff only (`saas_leads_staff_all`).
- service role: insert, and the staff PATCH/DELETE route.

## Triggers
- None.

## Written by / read by
- Write: `app/api/saas/lead/route.ts` (insert, from the marketing form) — api-public;
  `app/api/admin/saas-leads/[id]/route.ts` (update/delete) — api-admin.
- Read: `app/(admin)/admin/(platform)/platform/enquiries/page.tsx` and `platform/companies/new/page.tsx`
  (platform-console, via service role).
