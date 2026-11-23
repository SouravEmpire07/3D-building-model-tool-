# Pre-baseline migrations (history only — never applied)

These files were the repo's migration history before 23 Nov 2026. They did not
match the live database: no file created `phases`, version numbers differed from
the live `supabase_migrations.schema_migrations` table (54 entries), and the
`workspace-dev` branch (created 6 Nov 2026) shows MIGRATIONS_FAILED.

`../20261123000000_baseline.sql` replaces them. It is generated from the live
catalog by `../../baseline/generate.sql`. Supabase CLI ignores this sub-folder.
