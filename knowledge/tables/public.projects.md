---
id: tables/public.projects
type: table
title: projects
summary: A development (plotted, apartment, villa, mixed) — publish flag, pricing base, site-plan/map artwork and identifier pattern.
files: [supabase/migrations/20261123000000_baseline.sql, supabase/migrations/20261123110808_office_enum_labels.sql, web/types/db.ts]
tables: [public.projects]
depends_on: [modules/db-functions, tables/public.companies, tables/public.company_subscriptions]
used_by: [modules/admin-projects, modules/admin-company, modules/admin-inventory, modules/admin-mapping, modules/platform-console, modules/public-site, modules/site-plan-viewer, modules/project-map, modules/seo, modules/proxy-and-tenancy, modules/lib-auth, modules/lib-supabase, flows/create-and-publish-project, flows/polygon-mapping, flows/public-page-render]
updated: 2026-12-01
---

# projects

## Purpose
Root of the inventory tree and the unit of publishing and billing. Row type `Project`.

## Notable columns
- `slug` — unique per company (`projects_company_id_slug_key`), CHECK `projects_slug_format`
  (lowercase, up to 60 chars). It is the first path segment on the tenant host.
- `kind` (enum `project_kind`; `managed_office` added in Phase 1) — counted by the per-type publish limit.
- `is_published` — gates every anon read of the project and its children (`project_is_public`).
- `identifier_pattern` (default `{number}`) — template for `units.identifier`.
- `base_rate_per_sqft`, `floor_rise_per_sqft`, `floor_rise_from_level` — inputs of
  `public.unit_effective_rate`; changing them re-prices every unit (trigger).
- `site_plan_image_url` + `site_plan_width/height` — the plan's natural pixel size IS the
  polygon space for floor-less shapes. `map_overlay_image_url` must be a same-size cutout.
  `geo_bounds` (jsonb `{west,east,south,north}`, no rotation) pins the plan on the map. Managed offices use it
  too, for the staff View in Map page (design 2026-12-01): it is the north-up box of the whole site frame
  (0..`site_plan_width` by 0..`site_plan_height` px). Manyata's comes from its seed's OpenStreetMap frame
  (`supabase/seed/manyata/build_geo.py` writes `supabase/seed/office_demo_manyata_geo.sql`; live check
  `supabase/tests/office_map_position_checks.sql`). The editor's site edits keep it in step (move-all, grid
  resize, image import: see [office_projects](public.office_projects.md)).
- `map_view_enabled` — gates only `/[project]/map`; `/plan` is always available.

## Relationships
- `company_id` → companies CASCADE. Children (all CASCADE): blocks, phases, buildings, floors,
  units, charge_templates, project_documents, project_members, map_decorators.
  `enquiries.project_id` SET NULL.

## Access
- anon: SELECT when `is_published AND public.company_is_active(company_id)`.
- authenticated: SELECT staff OR `is_owner_of(company_id)` OR `can_read_project(id)`;
  UPDATE staff OR owner OR `can_write_project(id)` (so editors can also flip `is_published`);
  INSERT and DELETE staff OR owner only.
- service role: bypass (used by the API routes, e.g. `/api/og`).
- The UPDATE `WITH CHECK` does not pin `company_id`: as written, an editor could move a project
  to another company's id (inference from the policy text, not tested).

## Triggers
- `projects_enforce_limit` (BEFORE INSERT/UPDATE OF is_published, company_id, kind) →
  `private.enforce_project_limit`: when a project becomes published (or changes company/kind
  while published) checks the `company_subscriptions` caps (total, or per kind where a missing
  kind = 0) under an advisory lock; raises "Publish limit reached". Drafts are free.
- `projects_after_price_change` (AFTER UPDATE OF the three price columns, only on a real change)
  → rewrites `units.total_price` for every unit of the project.
- `projects_touch` → `updated_at`.

## Written by / read by
- Write: `components/admin/project/CreateProject.tsx` (insert), `ProjectFields.tsx`,
  `PublishPanel.tsx`, `components/admin/GeoTagModal.tsx`, `DeleteProject.tsx` (admin-projects);
  `polygon/PolygonEditor.tsx` (admin-mapping).
- Read: `lib/queries.ts` (lib-supabase), `lib/company.ts` (proxy-and-tenancy), `lib/limits.ts`
  (lib-auth), admin pages for projects / inventory / mapping (admin-projects, admin-inventory,
  admin-mapping) and company / enquiries / landmarks / team (admin-company), platform pages
  (platform-console), `app/api/og` (seo).
