---
id: flows/create-and-publish-project
type: flow
title: Create and publish a project
summary: New project form inserts a draft, the manage screen walks the layers, and the Publish toggle flips is_published where enforce_project_limit charges the plan cap.
files:
  - web/app/(admin)/admin/(dash)/projects/new/page.tsx
  - web/components/admin/project/CreateProject.tsx
  - web/app/(admin)/admin/(dash)/projects/[id]/page.tsx
  - web/components/admin/project/layers.ts
  - web/components/admin/project/PublishPanel.tsx
  - web/components/admin/project/errors.ts
  - web/lib/limits.ts
  - web/server/office/
  - web/components/admin/office/OfficeManage.tsx
tables:
  - public.projects
  - public.company_subscriptions
  - public.companies
  - public.office_projects
depends_on:
  - modules/admin-projects
  - modules/lib-auth
  - modules/db-functions
  - modules/office
updated: 2026-11-23
---

# Create and publish a project

## Steps
1. **Open** `/admin/projects/new` — `projects/new/page.tsx`: `requireMember()`. Unscoped
   staff (`isStaff && !acting`) get a company picker (all `companies`); otherwise the
   session's company. Tenant hosts computed with `tenantUrls()` for the slug preview.
2. **Submit** — `CreateProject.submit()`: requires a kind (`plotted` or `apartment`),
   company, slug (`slugify(name)` unless typed; the field uses `slugTyping` while typing), not in `RESERVED_PROJECT_SLUGS`. Browser
   insert into `public.projects` with `is_published:false`, `map_view_enabled:true`,
   `identifier_pattern` per kind.
   - RLS `projects_owner_insert`: `is_staff() or is_owner_of(company_id)`. An editor/viewer
     gets 42501 -> "Your role cannot create projects here".
   - Trigger `projects_enforce_limit` fires on INSERT but returns at once because
     `is_published` is false. Creation is never capped.
   - Unique slug violation 23505 -> "Another project already lives at /slug".
   - **Managed office** (tile `managed_office`): NOT a browser insert. `createOfficeProjectAction`
     → `createOfficeProject` (service: same slug/reserved rules) → repository →
     `rpc('office_create_project')`, which inserts `projects` (draft, map view off, pattern
     `{building}-{floor}{number}`) and `office_projects` in one transaction. Same RLS and the same
     error wording. See [office](../modules/office.md).
3. **Manage** — redirect to `/admin/projects/{id}`. For `kind = managed_office` the page returns
   `OfficeManage` after loading the project, its rank, company slug and `canPublishProject()` — its step 6 is the
   same `PublishPanel` in `siteOnly` form, which also rebuilds the office public pages after the write (see
   [office](../modules/office.md)); nothing below runs. Otherwise `projects/[id]/page.tsx` reads the
   project and everything layers need, plus `canPublishProject()` (`lib/limits.ts`: reads
   `company_subscriptions`, counts published projects excluding this one, per kind when
   `project_limit_mode = 'per_type'`). `buildLayers()` derives each layer's state from data;
   with no `?layer=` it opens the first unfinished one. Layers are suggestions, never gates.
4. **Set up** — details/location/site plan/pricing/media (`ProjectFields`), structure
   ([structure-editing](structure-editing.md)), mapping ([polygon-mapping](polygon-mapping.md)),
   charges, documents. Each is a direct browser write under `projects_editor_update`
   (`is_staff or is_owner_of or can_write_project`) or the child table's RLS.
5. **Publish** — `?layer=publish`, `PublishPanel`: shows "N of CAP published" (page adds 1
   when this one is live) and the `unfinished()` list as a summary. Pressing Published
   calls `write({is_published:true})` = `projects.update().eq('id')` from the browser.
   The toggle is never pre-disabled by the cap.
6. **Trigger** — `private.enforce_project_limit()` (BEFORE INSERT OR UPDATE OF
   `is_published, company_id, kind`, SECURITY DEFINER): skip if not published, or if it was
   already published with same company and kind; skip if no subscription row; take
   `pg_advisory_xact_lock` on the company; `per_type`: cap = `max_projects_by_kind[kind]`
   (missing = 0), count same-kind published others; `total`: `max_projects` null = unlimited.
   `used >= cap` raises "Publish limit reached - this account allows N ... and already has M."
7. **Result** — error: `sayError()` passes the sentence through; panel reverts the toggle.
   Success: `router.refresh()`; public visibility now via `projects_anon_read`
   (`is_published and company_is_active(company_id)`), live after the public ISR window (300 s).

## Failure cases
- Cap reached or kind not sold (cap 0): trigger exception, shown verbatim.
- Subscription suspended/deleted: publish works but the public site stays dark
  (`company_is_active` false) and non-staff see `SubscriptionLock` in the admin.
- Changing `kind` or moving company on a published project re-runs the cap check.
- Lowering a cap below usage is legal: nothing is unpublished, new publishes are refused.
- `lib/limits.ts` comments point at `supabase/migrations/20260907000002_*.sql`, which no
  longer exists; the trigger is in the baseline migration.
