# Phase 0 — Database baseline and knowledge base

> **For agentic workers:** executed natively (superpowers:executing-plans). Steps use `- [ ]` for tracking.

**Goal:** Make the repo match the live database, and give Claude a whole-app map in `knowledge/`.

**Architecture:** The baseline is generated from the live Postgres catalog (not from the repo's migration history), checked by applying it to a throwaway Supabase branch and comparing catalog fingerprints. The knowledge base is plain Markdown with a fixed front-matter header, plus a Node link checker.

**Tech stack:** Supabase (Postgres 17), `xplore-supabase` MCP server, Node 26 (`check.mjs`, no dependencies).

**Status:** done 23 Nov 2026 (commit `9dcb3de`). Paths below were written before the docs moved into the repo: `managed-office-docs/` is now `docs/managed-office/`.

**Spec:** `managed-office-docs/03-implementation-plan.md` (Phase 0), decisions 19–23 in `managed-office-docs/06-decisions-and-open-questions.md`.

## Global constraints

- No change to the live database. Writes only go to the temporary branch, which is deleted afterwards.
- No app code changes in this phase.
- Baseline covers schemas `public`, `private`, `archive`, `archive_private`; policies on `storage.objects`; `storage.buckets` rows; triggers on those schemas; the `supabase_realtime` publication; grants to `anon` / `authenticated` / `service_role`.
- Baseline is schema plus bucket configuration only, no table data.
- Knowledge files: Markdown, front matter `id`, `type` (module | table | flow | decision | guide), `files`, `tables`, `depends_on`, `used_by`. Residential data access is marked `pattern: old` (direct-to-Supabase); office code will be `pattern: layered`.

## Review focus

1. Functions whose bodies reference objects created later in the file (ordering): baseline must apply in one pass on an empty schema.
2. Policies referencing `private.*` helpers that are created after the policy: functions before policies.
3. Grants revoked by `security_revoke_function_grants_explicit`: the baseline must reproduce the revokes, not Postgres defaults.
4. Enum label order: must match live exactly.
5. Knowledge files naming paths that do not exist: `check.mjs` must fail on them.

---

### Task 1: Carry over CLAUDE.md cleanup
- [ ] Copy `Xplore-PDIM-2/CLAUDE.md` over `CLAUDE.md`; review the diff.

### Task 2: Generate the baseline
**Files:** create `supabase/migrations/20261123000000_baseline.sql`; move existing migration files to `supabase/migrations/_pre_baseline/`.
- [ ] Generate, in order: schemas → extensions → enum types → tables (columns, defaults) → sequences → constraints (PK/unique/check, then FK) → indexes → views → functions → triggers → RLS enable + policies → grants → storage buckets → publication.
- [ ] Each section produced by a catalog query, so it can be re-run.

### Task 3: Verify on a branch
- [ ] Create a branch; drop the app schemas there; apply the baseline.
- [ ] Run the fingerprint query (`supabase/baseline/fingerprint.sql`) on live and branch; every section hash must match.
- [ ] Delete the branch.

### Task 4: Knowledge base
**Files:** `knowledge/INDEX.md`, `knowledge/{modules,tables,flows,decisions}/*.md`, `knowledge/check.mjs`, `knowledge/README.md` (format rules).
- [ ] Write format rules and `check.mjs` first; `node knowledge/check.mjs` passes on an empty base.
- [ ] Tables: one file per `public` table, from the live catalog.
- [ ] Modules: one file per app area.
- [ ] Flows: sign-in and roles, create/publish project, structure editing, unit status change, public plan page, enquiry, uploads, platform/company lifecycle.
- [ ] `node knowledge/check.mjs` passes.

### Task 5: Wire up and finish
- [ ] `CLAUDE.md` points to `knowledge/INDEX.md` first.
- [ ] Tick the Phase 0 checklist in `managed-office-docs/05-database-schema.md`.
- [ ] Commit, push to `3d-office-view`, report, stop.
