---
id: modules/db-functions
type: module
title: Postgres functions and triggers
summary: Every SQL function in schemas private and public — RLS helpers, trigger functions, pricing and public gates — with security mode, grants and the triggers that call them.
pattern: none
files: [supabase/migrations/20261123000000_baseline.sql, supabase/migrations/20261123111232_office_tables.sql, supabase/migrations/20261123112820_office_review_fixes.sql]
tables: [public.units, public.projects, public.members, public.company_subscriptions, public.charge_templates, public.charge_overrides, public.project_members]
used_by: [tables/public.units, tables/public.projects, tables/public.members, tables/public.blocks, tables/public.buildings, tables/public.floors, tables/public.phases, tables/public.unit_shapes, tables/public.unit_images, tables/public.unit_documents, tables/public.project_documents, tables/public.charge_templates, tables/public.charge_overrides, tables/public.map_decorators, tables/public.company_subscriptions, tables/public.companies, modules/lib-auth, modules/public-site, modules/proxy-and-tenancy, modules/api-public, modules/office, tables/public.office_projects, tables/public.office_blocks, tables/public.office_buildings, tables/public.office_floors, tables/public.office_units, tables/public.office_leases, tables/public.office_lease_documents]
updated: 2026-11-23
---

# Postgres functions and triggers

Source: baseline sections 04 (functions), 09 (triggers), 12 (grants). DEFINER = SECURITY DEFINER
(runs as owner, bypasses RLS); otherwise SECURITY INVOKER. Schema `private` has USAGE for
authenticated + service_role only, so anon can never call a `private.*` function even though
section 12 grants EXECUTE on each to `authenticated` **and `PUBLIC`**. A default-privileges line
auto-grants EXECUTE on every future `private` function to authenticated.

## Authorisation helpers (schema private) — used inside RLS policies
- `is_staff()` — DEFINER. True when the caller has an active member row with `company_id` null.
- `member_company()` — DEFINER. The caller's active member `company_id` (null for staff or none).
- `is_owner_of(company)` — DEFINER. Caller is an active `is_owner` member of that company.
- `project_rank(project)` — DEFINER. 4 = staff or owner of the project's company; else
  project_members role admin 3 / editor 2 / viewer 1; 0 = none. Mirrored by `projectRank()` in
  `web/lib/admin.ts`.
- `can_read_project(project)` — INVOKER, `project_rank >= 1`.
- `can_set_status(project)` — INVOKER, `project_rank >= 1` (same as read; the viewer
  restriction lives in the `units_guard_viewer` trigger).
- `can_write_project(project)` — INVOKER, `project_rank >= 2`.
- `can_admin_project(project)` — INVOKER, `project_rank >= 3` (project_members management).
- EXECUTE for all: authenticated, PUBLIC (not usable by anon, see above).

## Trigger functions (schema private) — EXECUTE: authenticated, PUBLIC
- `touch_updated_at()` — INVOKER, sets `updated_at = now()`. Triggers: `blocks_touch`,
  `buildings_touch`, `charge_overrides_touch`, `charge_templates_touch`, `companies_touch`,
  `company_subscriptions_touch`, `floors_touch`, `members_touch`, `phases_touch`,
  `projects_touch`, `unit_shapes_touch`.
- `inherit_company_from_project()` — INVOKER, copies `company_id` from the row's project.
  Triggers: `blocks_company`, `buildings_company`, `charge_templates_company`, `floors_company`,
  `map_decorators_company`, `project_documents_company`. (Not on `phases`.)
- `inherit_company_from_unit()` — INVOKER, copies `company_id` from the row's unit. Triggers:
  `charge_overrides_company`, `unit_documents_company`, `unit_images_company`,
  `unit_shapes_company`.
- `units_before_write()` — INVOKER. Trigger `units_before_write`: company from project,
  identifier via `compose_identifier`, `status_changed_at` on status change, `updated_at`.
- `units_guard_viewer()` — INVOKER. Trigger `units_guard_viewer`: non-writers may change only
  status columns (allowlist via jsonb diff); skipped when `pg_trigger_depth() > 1`.
- `units_after_write()` — INVOKER. Trigger `units_after_write`: `refresh_unit_total` on insert
  or area / rate_override / floor change.
- `charge_overrides_after_write()` — INVOKER. Trigger of the same name: re-price one unit.
- `charge_templates_after_write()` — INVOKER. Trigger of the same name: re-price every unit of
  the project.
- `projects_after_price_change()` — INVOKER. Trigger of the same name (AFTER UPDATE OF the price
  columns, WHEN they differ): re-price every unit of the project.
- `enforce_project_limit()` — **DEFINER** (must read subscriptions the caller may not write).
  Trigger `projects_enforce_limit`: publish caps, total or per-kind, advisory-locked per company.
- `enforce_member_limit()` — **DEFINER**. Trigger `members_enforce_limit`: active-member cap.
- Helpers called by triggers: `compose_identifier(project, building, floor, number)` — INVOKER,
  fills `{block}{building}{floor}{number}` and trims separators; `refresh_unit_total(unit)` —
  INVOKER SQL, `update units set total_price = unit_total_price(unit)`.
- Because the re-pricing functions are INVOKER, their `UPDATE units` runs under the caller's
  RLS (fine: anyone who can write the source row has rank ≥ 1 on the project).

## Pricing functions (schema public) — INVOKER; EXECUTE: anon, authenticated, PUBLIC, service_role
- `unit_effective_rate(unit)` — `rate_override`, else `base_rate_per_sqft + max(0, floor.level -
  floor_rise_from_level) * floor_rise_per_sqft`.
- `unit_charges(unit)` — the unit's resolved charge lines: project templates merged with
  per-unit overrides (override fields win, `is_removed` drops), plus ad-hoc overrides.
- `unit_total_price(unit)` — base = rate × area; + flat + per_sqft × area; + base × Σ%(basis
  base); + (base + flat + per_sqft amounts) × Σ%(basis base_plus_charges). Writes nothing; triggers cache it in
  `units.total_price`.
- The public unit page calls `rpc('unit_effective_rate')` and `rpc('unit_charges')` with the anon
  client; being INVOKER they rely on the anon policies of units / charge tables.

## Public gates (schema public) — DEFINER; EXECUTE: anon, authenticated, PUBLIC, service_role
- `company_is_active(company)` — true unless a subscription row exists with status other than
  `active` (missing row ⇒ true). Used by `projects_anon_read`, `landmarks_anon_read`,
  `project_is_public`, and `lib/company.ts` `isCompanyActive` (fail-open) for `<PausedSite>`.
- `project_is_public(project)` — project exists, `is_published`, and `company_is_active`. Used by
  every child-table anon policy and by `/api/docs/[id]`.

## Managed-office trigger functions (schema private, migration `20261123111232_office_tables`)
All SECURITY INVOKER with a fixed `search_path`; they run with the caller's rights, so RLS applies inside them.
- `office_inherit_ownership()` — BEFORE INSERT/UPDATE on all seven `office_*` tables: copies `project_id`/`company_id` from the parent row (by `TG_TABLE_NAME`); a parent the caller cannot see raises 42501.
- `office_units_before_write()` — stamps `status_changed_at` when `office_status` changes; `updated_at` always.
- `office_units_guard_viewer()` — same shape as `units_guard_viewer`: below `can_write_project`, only `office_status` may change; skipped at trigger depth > 1.
- `office_units_sync_unit_status()` — AFTER INSERT/UPDATE OF office_status: keeps `units.status` in step (reserved→negotiation, occupied/notice→booked).
- `office_leases_check_seats()` — refuses a current lease that would exceed `office_units.seat_capacity` (23514), advisory-locked per unit.
- `public.office_create_project(company, name, slug, description, rera, lat, lng)` — SECURITY INVOKER, EXECUTE authenticated + service_role only (migration `20261123112820_office_review_fixes`): inserts the `managed_office` project (draft, map view off, pattern `{building}-{floor}{number}`) and its `office_projects` row in one transaction. Caller's RLS decides (`projects_owner_insert`).
- `office_leases_check_seats()` was replaced in the same migration: an UPDATE that keeps the same unit, does not raise seats and was already current is never re-judged, so a lease on an over-booked unit can still be edited.
- Reused: `touch_updated_at()` for `updated_at` on the office tables. Details per table: [office_units](../tables/public.office_units.md), [office_leases](../tables/public.office_leases.md).

## archive / archive_private
17 v1 functions (e.g. `archive.check_submission_quota`, `archive.run_subscription_lifecycle`,
`archive_private.is_admin`) serve only the archived tables — see [archive](../tables/archive.md).
Exception: `archive.rls_auto_enable()` (DEFINER) backs the live event trigger `ensure_rls`, which
enables RLS on every table created in `public`.

## Observations
- Status mismatch: `company_is_active` is `status = 'active'`, and the CHECK allows only
  active/suspended/deleted, but CLAUDE.md "Subscription / Billing" still describes
  trialing/past_due, `plan`, `current_period_end`, razorpay — those are v1 (`archive`) only.
- `saas_leads` CHECK lacks `converted`, which the app writes on lead conversion
  (`web/types/db.ts:320`, `web/app/api/admin/saas-leads/[id]/route.ts:137`) — that update fails.
- `units.status_changed_by` is never set (no trigger, no app code), yet `units_guard_viewer`'s
  comment says these columns are "set by their own triggers".
- Unit identifiers are only recomposed when the unit row itself is written; renames of
  building / block / floor or a new `identifier_pattern` leave them stale, and the next viewer
  status change then fails the guard.
- `USING (true)`: only `companies_anon_read` in `public` (anon, deliberate). In `archive`, nine
  anon-readable `true` policies remain.
- RLS on with no policies (service role only): `submission_events`, `health_runs`, `job_runs`,
  `ru_turns`, `archive.submission_events`, `archive.subscription_notices`. `health_runs`,
  `job_runs`, `ru_turns` have no code and no migration in this repo — foreign tables.
- `phases` has no company-inheritance trigger and its read policy is company-scoped (not
  project-scoped like its siblings).
- No same-company check on `unit_landlords` (landlord vs unit) or `project_members` (member vs
  project); `projects_editor_update` WITH CHECK does not pin `company_id`.
- FKs without a supporting index: every `company_id` except on projects, members, landmarks,
  enquiries, activity_log (blocks, buildings, floors, phases, units, unit_shapes, unit_images,
  unit_documents, charge_*, project_documents, map_decorators, landlords); also
  `activity_log.actor_id`, `charge_overrides.template_id`, `enquiries.unit_id`,
  `project_members.granted_by`, `saas_leads.converted_company_id`, `unit_landlords.landlord_id`,
  `units.status_changed_by`. Company purges cascade through all of them; `unit_shapes.company_id`
  is also filtered by `getProjectBundle`.
- `submission_events` has no `ip_hash` index and no retention purge (it keeps phone numbers).
- `supabase_realtime` publication has no tables (not visible in the baseline; established on the
  live DB), so the site-plan live-status subscription receives nothing.
