---
id: INDEX
type: guide
title: Knowledge base — start here
summary: One-screen map of the whole app (architecture, request paths, data flow) with links to every module, flow, table and decision.
files: [CLAUDE.md, knowledge/README.md, docs/managed-office/]
updated: 2026-11-23
---

# Xplore-PDIM / BookSFT — start here

A multi-tenant property-inventory SaaS. Each client company gets a public site at
`{slug}.xploresft.com` showing its projects (plots, apartments, villas) on an interactive site plan
and map, and an admin dashboard to build the inventory and track unit status. Platform staff run a
super-admin console. Code: `web/` (Next.js 16 App Router, React 19, TypeScript, Tailwind v4) on
Supabase (Postgres + RLS, Auth, Storage, Realtime), deployed on Vercel.

**Read with:** `CLAUDE.md` (operating rules, gotchas — always loaded) and, for the managed-office
work, `docs/managed-office/`. Format rules for this folder: [README.md](README.md).
Check: `node knowledge/check.mjs`.

## Architecture

```
                         browser
          ┌──────────────────┼───────────────────────────┐
  {slug}.xploresft.com   {slug}.admin.* / admin.booksft.*   /api/*  (outside proxy matcher)
          │                  │                              │
      web/proxy.ts ── Host → company slug, rewrite; guardAdmin for /admin/*
          │                  │                              │
  app/(public)/[company]  app/(admin)/admin/            app/api/**
  Server Components,      (dash) company admin          route handlers:
  static + revalidate     (platform) super admin        service role for public writes
  createStaticClient      client components             and privileged admin actions,
  (anon, RLS)             createBrowserClient (RLS)     each re-checks the caller
          └──────────────────┼──────────────────────────────┘
                             ▼
     Supabase Postgres: schema public (27 tables + view), private (auth helpers),
     archive (v1 data). RLS on every table, keyed on private.project_rank().
     Triggers own derived data: identifiers, price totals, company_id, viewer guard.
     Storage: 10 buckets, uploads under {companyId}/ via signed URLs.
```

Data-access patterns (`pattern:` in each module header): `old` = component writes to Supabase
directly, `server` = server-only reads / API routes, `layered` = managed-office code (screen →
action → service → repository). See [data-access-patterns](decisions/data-access-patterns.md).

## Inventory model

`projects` → `blocks`? → `buildings`? → `floors`? → `units` (+ `unit_shapes` polygons, one per
unit per surface: site plan when `floor_id` is null, else that floor's plan). `phases` are sales
windows, separate from physical `blocks`. Middle levels are optional, which is how plots, villas
and towers share one model. Pricing: `charge_templates` / `charge_overrides`, totals kept in
`units.total_price` by triggers.

## Modules

| Area | Modules |
|---|---|
| Company admin | [admin-shell](modules/admin-shell.md) · [admin-projects](modules/admin-projects.md) · [admin-structure](modules/admin-structure.md) · [admin-inventory](modules/admin-inventory.md) · [admin-mapping](modules/admin-mapping.md) · [admin-company](modules/admin-company.md) |
| Platform | [platform-console](modules/platform-console.md) |
| Managed office (layered) | [office](modules/office.md) |
| Public site | [public-site](modules/public-site.md) · [site-plan-viewer](modules/site-plan-viewer.md) · [project-map](modules/project-map.md) · [seo](modules/seo.md) · [marketing](modules/marketing.md) |
| Server | [api-admin](modules/api-admin.md) · [api-public](modules/api-public.md) · [proxy-and-tenancy](modules/proxy-and-tenancy.md) |
| Shared libs | [lib-supabase](modules/lib-supabase.md) · [lib-auth](modules/lib-auth.md) · [uploads](modules/uploads.md) · [app-shell](modules/app-shell.md) |
| Database | [db-functions](modules/db-functions.md) · tables below |

## Flows

| Who | Flows |
|---|---|
| Staff / members | [admin-sign-in](flows/admin-sign-in.md) · [create-and-publish-project](flows/create-and-publish-project.md) · [structure-editing](flows/structure-editing.md) · [polygon-mapping](flows/polygon-mapping.md) · [unit-status-change](flows/unit-status-change.md) · [team-and-roles](flows/team-and-roles.md) · [file-upload](flows/file-upload.md) |
| Platform staff | [company-provisioning](flows/company-provisioning.md) · [act-as-company](flows/act-as-company.md) · [password-reset](flows/password-reset.md) · [subscription-lifecycle](flows/subscription-lifecycle.md) |
| Public visitors | [public-page-render](flows/public-page-render.md) · [site-plan-live-status](flows/site-plan-live-status.md) · [unit-enquiry](flows/unit-enquiry.md) · [document-download](flows/document-download.md) |
| Managed office | [office-model-view](flows/office-model-view.md), [office-edit-model](flows/office-edit-model.md), [office-units-leases](flows/office-units-leases.md), [office-public-view](flows/office-public-view.md) |

## Tables (`public`)

- Tenancy and people: [companies](tables/public.companies.md) · [company_subscriptions](tables/public.company_subscriptions.md) · [members](tables/public.members.md) · [project_members](tables/public.project_members.md) · [admins](tables/public.admins.md) (v1 shim view)
- Inventory: [projects](tables/public.projects.md) · [phases](tables/public.phases.md) · [blocks](tables/public.blocks.md) · [buildings](tables/public.buildings.md) · [floors](tables/public.floors.md) · [units](tables/public.units.md) · [unit_shapes](tables/public.unit_shapes.md)
- Pricing: [charge_templates](tables/public.charge_templates.md) · [charge_overrides](tables/public.charge_overrides.md)
- Media and documents: [unit_images](tables/public.unit_images.md) · [unit_documents](tables/public.unit_documents.md) · [project_documents](tables/public.project_documents.md)
- Ownership (internal only): [landlords](tables/public.landlords.md) · [unit_landlords](tables/public.unit_landlords.md)
- Map: [landmarks](tables/public.landmarks.md) · [map_decorators](tables/public.map_decorators.md)
- Leads: [enquiries](tables/public.enquiries.md) · [saas_leads](tables/public.saas_leads.md) · [submission_events](tables/public.submission_events.md)
- Operations: [activity_log](tables/public.activity_log.md) · [job_runs](tables/public.job_runs.md) · [health_runs](tables/public.health_runs.md) · [ru_turns](tables/public.ru_turns.md)
- Managed office: [office_projects](tables/public.office_projects.md) · [office_blocks](tables/public.office_blocks.md) · [office_buildings](tables/public.office_buildings.md) · [office_floors](tables/public.office_floors.md) · [office_units](tables/public.office_units.md) · [office_leases](tables/public.office_leases.md) (staff-only) · [office_lease_documents](tables/public.office_lease_documents.md) (staff-only)
- v1: [archive](tables/archive.md)

## Decisions

[security-model](decisions/security-model.md) · [multi-tenancy](decisions/multi-tenancy.md) ·
[data-access-patterns](decisions/data-access-patterns.md) ·
[migrations-baseline](decisions/migrations-baseline.md) · [known-issues](decisions/known-issues.md)

## Work in progress

Managed-office 3D model builder on branch `3d-office-view`: plan in `docs/managed-office/`
(phases 0–6, one at a time with the owner's go-ahead; Phases 0–5 done, Nov 2026; Phase 6 — live status and hardening — next). Office code will appear as `layered`
modules under `web/server/office/`, `web/lib/office/`, `web/components/office/`.
