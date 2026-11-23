---
id: tables/public.charge_templates
type: table
title: charge_templates
summary: Project-wide itemised price lines (premiums, fees, taxes) that every unit inherits unless a charge_override changes or removes them.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.charge_templates]
depends_on: [modules/db-functions, tables/public.projects]
used_by: [modules/admin-projects, modules/public-site, tables/public.charge_overrides, tables/public.units]
updated: 2026-11-23
---

# charge_templates

## Purpose
The project's charge sheet. `public.unit_charges(unit)` merges these with the unit's
[charge_overrides](public.charge_overrides.md); `public.unit_total_price` sums them.
Row type `ChargeTemplate`.

## Notable columns
- `kind` (enum `charge_kind`): `flat` (rupees), `per_sqft` (× `units.area_sqft`), `percentage`.
- `basis` (enum `charge_basis`, default `base`) — only meaningful for `percentage`: `base` =
  % of rate × area; `base_plus_charges` = % of (base + flat + per-sqft lines), e.g. stamp duty.
  Percentages never compound on other percentages.
- `value`, `label`, `display_order`.
- Convention (CLAUDE.md): facing/corner/park premiums are `per_sqft` lines, never folded into the rate.

## Relationships
- `project_id` → projects CASCADE; `company_id` → companies CASCADE.
- `charge_overrides.template_id` → charge_templates CASCADE.

## Access
- anon: SELECT when `public.project_is_public(project_id)` (needed because `unit_charges` is
  SECURITY INVOKER and is called by the anon unit page).
- authenticated: SELECT `can_read_project`; ALL `can_write_project`.

## Triggers
- `charge_templates_after_write` (AFTER INSERT/UPDATE/DELETE) → `private.charge_templates_after_write`:
  recomputes `total_price` for every unit of the project (runs as the caller, so it goes through
  the units UPDATE policy; also bumps each unit's `updated_at`).
- `charge_templates_company` (BEFORE INSERT/UPDATE) → `private.inherit_company_from_project`.
- `charge_templates_touch` → `updated_at`.

## Written by / read by
- Write + read: `components/admin/project/ChargesEditor.tsx` — admin-projects.
- Read: `app/(admin)/admin/(dash)/projects/[id]/page.tsx` (admin-projects); indirectly by the
  unit page via `rpc('unit_charges')` (public-site).
