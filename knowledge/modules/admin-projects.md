---
id: modules/admin-projects
type: module
title: Admin projects (list, create, manage)
summary: Project list, the short create form, and the layered manage screen whose layers depend on project kind, including publish (where the plan cap bites), documents, map pinning and delete.
pattern: old
files:
  - web/app/(admin)/admin/(dash)/projects/page.tsx
  - web/app/(admin)/admin/(dash)/projects/new/
  - web/app/(admin)/admin/(dash)/projects/[id]/page.tsx
  - web/components/admin/project/
  - web/components/admin/DeleteProject.tsx
  - web/components/admin/ProjectDocuments.tsx
  - web/components/admin/GeoTagButton.tsx
  - web/components/admin/GeoTagModal.tsx
tables:
  - public.projects
  - public.companies
  - public.company_subscriptions
  - public.project_documents
  - public.charge_templates
  - public.charge_overrides
  - public.units
  - public.unit_shapes
  - public.phases
  - public.blocks
depends_on:
  - modules/admin-shell
  - modules/lib-auth
  - modules/lib-supabase
  - modules/uploads
  - modules/admin-structure
used_by:
  - flows/create-and-publish-project
  - flows/document-download
  - modules/admin-inventory
  - modules/admin-mapping
updated: 2026-11-23
---

# Admin projects

## Key files
- `projects/page.tsx` — server list. Scoped company ⇒ `listProjects(db, company.id)`;
  unscoped staff ⇒ every project plus owning company names. Unit counts from `units`
  narrowed to the listed ids.
- `projects/new/page.tsx` + `project/CreateProject.tsx` — type, name, slug, description,
  RERA, lat/lng (`LocationField` → `MapPinPicker`, MapLibre, dynamic `ssr:false`). Browser
  insert into `projects` with `is_published:false`, `map_view_enabled:true` and
  `identifier_pattern` seeded per kind (`{number}` plots, `{building}-{floor}{number}`
  apartments). Rejects `RESERVED_PROJECT_SLUGS` client-side; 23505 ⇒ slug taken. Unscoped
  staff pick the owning company.
- `projects/[id]/page.tsx` — server manage screen. Loads project (`PROJECT_COLUMNS`),
  `getProjectBundle`, `projectRank`, documents, charge templates, `canPublishProject`
  (`lib/limits.ts`), phases, blocks, charge-override counts. `canEdit = rank >= 2`.
- `project/layers.ts` — `buildLayers()` derives each layer's state from data (never stored);
  `isPlotted`, `unitNoun`, `progress`, `unfinished`. `project/LayerNav.tsx` renders them as
  `?layer=` links.
- `project/ProjectFields.tsx` — one form per section (`details`, `location`, `site-plan`,
  `numbering`, `pricing`, `media`); writes `projects` from the browser. Site-plan upload
  rescales site-plan shapes (`rescaleSiteShapes`) AFTER the upload lands.
- `project/ChargesEditor.tsx` — `charge_templates` CRUD (delete removed rows, then
  update/insert each). Trigger `charge_templates_after_write` recomputes `units.total_price`.
- `project/PublishPanel.tsx` — Draft/Published toggle and `map_view_enabled`; writes
  `projects` directly; prints allowance "N of CAP published". Props `siteOnly` (toggle only) and `afterWrite`
  are used by the office manage screen.
- `project/errors.ts` — `sayError()`: passes "limit reached" through verbatim, maps the
  viewer-guard message and 42501/RLS to role copy, 23505 to "already exists".
- `ProjectDocuments.tsx` — uploads to PRIVATE `documents` bucket, stores the bucket PATH
  in `project_documents.file_url`; public opens via `/api/docs/[id]`.
- `GeoTagButton.tsx` / `GeoTagModal.tsx` — "Pin to map": axis-aligned box over MapLibre,
  saves `projects.geo_bounds` (+ lat/lng if moved). Opacity slider is transient.
- `DeleteProject.tsx` — typed confirmation, browser `projects.delete()`.

## How project kind drives the screen
Kinds live in the `public.project_kind` enum (`plotted | apartment | villa | mixed`) and
`ProjectKind` in `web/types/db.ts`. Labels are duplicated as `KIND_LABEL` maps in
`projects/page.tsx`, `projects/[id]/page.tsx`, `company/page.tsx` and `lib/limits.ts`.
`CreateProject` offers only `plotted` and `apartment` ("Commercial" is a disabled tile, not
an enum value). `isPlotted()` is the only branch: `villa`/`mixed` behave like apartments,
except `MappingShell` also treats `mixed` as drawing on the site plan.
- Plotted: structure layer is "Numbering & phases" (always done); inventory is created by
  drawing on the site plan, so "start" links to mapping (or site plan if missing).
- Others: structure = buildings/floors; inventory comes from FloorList "generate".
- Mapping layer is `blocked` by the missing SURFACE (site plan, floor, or floor plan),
  not by kind. "Mapped" counts (unit, surface) pairs.
- With no `?layer=`, the first non-done layer opens.

## Publish limit
Enforced only by trigger `projects_enforce_limit` → `private.enforce_project_limit()`
(BEFORE INSERT/UPDATE OF `is_published, company_id, kind`); returns early unless the row is
or becomes published. Creation is never capped. `canPublishProject` excludes this project,
so the page adds 1 back when it is live. The toggle is never pre-disabled; a refusal surfaces
as the trigger's sentence via `sayError`.

## Invariants and gotchas
- RLS: insert/delete `projects` need staff or owner; update needs staff/owner/`can_write_project`.
- `DeleteProject` is shown for `rank >= 3` (`[id]/page.tsx:362`) but `projects_owner_delete`
  allows only staff/owner (rank 4). A project admin's delete matches 0 rows, PostgREST
  returns no error, and the UI redirects as if it worked.
- Numbering copy says changing the pattern "renames them all" (`ProjectFields.tsx:414`); no
  trigger recomputes existing `units.identifier` on a `projects` update. Identifiers only
  recompose when a unit row is written (incl. the price/charge triggers' `total_price` update).
- Deleting a project leaves storage files behind; enquiries survive (`project_id` SET NULL).
- No `revalidatePath` anywhere: public pages pick up edits within their ISR window (300 s).
