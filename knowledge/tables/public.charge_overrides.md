---
id: tables/public.charge_overrides
type: table
title: charge_overrides
summary: Per-unit changes to the charge sheet — override or remove an inherited template line, or add a unit-only line.
files: [supabase/migrations/20261123000000_baseline.sql, web/types/db.ts]
tables: [public.charge_overrides]
depends_on: [modules/db-functions, tables/public.units, tables/public.charge_templates]
used_by: [modules/admin-projects, modules/public-site]
updated: 2026-11-23
---

# charge_overrides

## Purpose
Row type `ChargeOverride`. Read by `public.unit_charges(unit)`:
- `template_id` set → each non-null field (`label`, `kind`, `value`, `basis`, `display_order`)
  replaces the template's; `is_removed = true` drops the line for this unit.
- `template_id` null → an extra line for this unit only (display_order defaults to 999).
Lines whose resolved `kind` or `value` is null are skipped.

## Notable columns
- Every field is nullable on purpose (null = inherit). `is_removed` default false.
- Unique `(unit_id, template_id)` — one override per inherited line. NULL template ids are not
  covered, so a unit may have many ad-hoc lines.

## Relationships
- `unit_id` → units CASCADE; `template_id` → charge_templates CASCADE; `company_id` → companies CASCADE.

## Access
- anon: SELECT when the unit's project passes `public.project_is_public`.
- authenticated: SELECT with `can_read_project` on the unit's project; ALL with `can_write_project`.

## Triggers
- `charge_overrides_after_write` (AFTER INSERT/UPDATE/DELETE) → `private.charge_overrides_after_write`:
  `refresh_unit_total` for the affected unit.
- `charge_overrides_company` (BEFORE INSERT/UPDATE) → `private.inherit_company_from_unit`.
- `charge_overrides_touch` → `updated_at`.

## Written by / read by
- **No v2 code writes this table** — there is no per-unit override editor yet. The pricing
  functions honour any rows that exist.
- Read: `app/(admin)/admin/(dash)/projects/[id]/page.tsx` (admin-projects); indirectly by the
  public unit page through `rpc('unit_charges')` (public-site).
