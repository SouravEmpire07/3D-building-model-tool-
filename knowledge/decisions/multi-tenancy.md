---
id: decisions/multi-tenancy
type: decision
title: One app, many companies, one subdomain each
summary: The company is the subdomain; proxy.ts rewrites public paths into app/(public)/[company]/ and every query is company-scoped.
files: [web/proxy.ts, web/lib/tenant.ts, web/lib/company.ts]
tables: [public.companies, public.company_subscriptions]
depends_on: [modules/proxy-and-tenancy]
updated: 2026-11-23
---

# Multi-tenancy

## Rule

- One `companies` row per client, served at `{slug}.xploresft.com`. Public URLs never contain the
  company: `proxy.ts` resolves the slug from the Host and rewrites into `app/(public)/[company]/…`.
- Admin hosts: `admin.booksft.*` is the platform console; `{slug}.admin.*` is that company's admin.
- Every public query filters by `company_id` (or joins through `projects`). RLS is company- and
  project-scoped through the `private.*` helpers.
- `members.company_id IS NULL` means platform staff, who see every company and may "act as" one
  through the httpOnly `bsft_acting_company` cookie.
- Uploads are stored under `{companyId}/…`; `/api/storage/upload-url` enforces the prefix for
  non-staff.
- A suspended company's public site shows `PausedSite` (gate: `public.company_is_active`,
  fail-open in `lib/company.ts`).

## Why

Zero infrastructure per client: wildcard DNS plus a `companies` row means the site is live.

## Where enforced

`proxy.ts` (routing, admin host checks), `lib/tenant.ts` (slug parsing and reserved slugs, kept in
sync with the `companies_slug_reserved` CHECK), `lib/admin.ts` (scoping staff to the host or acting
company), RLS policies. Full detail: CLAUDE.md, section "Multi-Tenant".
