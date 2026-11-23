---
id: decisions/migrations-baseline
type: decision
title: The database baseline and how migrations work from here
summary: One baseline migration generated from the live catalog replaces the broken history; new migrations go after it.
files: [supabase/migrations/20261123000000_baseline.sql, supabase/baseline/, supabase/migrations/_pre_baseline/]
tables: [public.units, archive]
depends_on: [modules/db-functions]
updated: 2026-11-23
---

# Migrations baseline

## Rule

- `supabase/migrations/20261123000000_baseline.sql` is the full schema of the live project
  `etwzcmtqprtoczxdkxga` as of 23 Nov 2026: schemas `public`, `private`, `archive`,
  `archive_private`; enums, tables, functions, constraints, indexes, the `public.admins` view,
  triggers, RLS switches and policies (including `storage.objects`), exact grants, `postgres`'s
  default privileges for `private` and `public` (future objects), comments, the 10 storage buckets, and the `ensure_rls` event trigger.
  No table data.
- **Never edit the baseline.** Every schema change is a new migration file with a later timestamp.
- The old files are in `supabase/migrations/_pre_baseline/` for history only.

## Why

The repo's migration files did not match the live database: no file created `phases`, version
numbers differed from the 54 rows in the live `supabase_migrations.schema_migrations`, and the seed
inserts a column that was dropped. Reading the live catalog was the only reliable source.

## How it was made and checked

1. `supabase/baseline/generate.sql` (run with `set search_path to pg_catalog;` so names come out
   schema-qualified) emits ordered DDL per section.
2. `extract.py` pulls the rows out of a saved query result; `build.py` writes the migration.
3. `supabase/baseline/fingerprint.sql` hashes 17 categories of schema objects;
   `fingerprint.live.json` holds the live values. A database built from the baseline must produce
   the same hashes. Grants are compared by meaning (exploded and sorted, NULL read as the owner's
   built-in default) and comments by column name, because aclitem order and column numbers
   legitimately differ between live (which has dropped columns) and a rebuilt database.
4. Verified 23 Nov 2026: the baseline was applied to a throwaway branch (`phase0-baseline-check`,
   since deleted) and all 17 categories matched live.

## After the baseline

- Later migrations: `20261123110808_office_enum_labels.sql`, `20261123111232_office_tables.sql`,
  `20261123112820_office_review_fixes.sql` (managed office, Phase 1), applied to live with the MCP `apply_migration` tool; each file is
  named after the version the tool recorded.
- `fingerprint.live.json` is the snapshot of live AS OF THE BASELINE. Comparing a database built
  from baseline + later migrations against it will differ by exactly those migrations.

## Caveats

- The live `supabase_migrations.schema_migrations` still lists the 54 historical versions and not
  the baseline. That only matters to the Supabase CLI (`db push` would complain). Migrations applied
  through the MCP `apply_migration` tool are recorded there automatically. Repairing the history
  (`supabase migration repair`) is a separate, owner-approved step.
- Functions are created with `check_function_bodies = off` because SQL functions reference each
  other in no particular order.
- **Default privileges are copied from live on purpose.** Live is an older Supabase project: a
  table, sequence or function that `postgres` creates in `public` is granted to `anon`,
  `authenticated` and `service_role` automatically. New Supabase projects ship stricter defaults
  (no Data API access until granted). The baseline replays live's looser defaults so a fresh
  database behaves like live. Tightening them is a separate decision —
  [known-issues](known-issues.md) item 17a. Either way, new migrations should still grant
  explicitly and rely on RLS (the `ensure_rls` event trigger turns it on for new `public` tables).
