# Managed-office 3D model builder — planning documents

Status: **All phases (0–6) done** (23–26 Nov 2026, branch `3d-office-view`): foundations, the 3D staff viewer, the Manyata demo, the editor (site to floors), units, status and leases with private documents, the public view (3D plan page, office landing page, per-unit enquiries, deposit in months of rent) and hardening (live status in the staff and public views, a database rule refusing out-of-step residential status edits on office units, public pages rebuilt on every office edit). Each phase's checks and results are recorded in [03-implementation-plan.md](03-implementation-plan.md). Not yet merged or deployed; Manyata stays a draft until deployment (decision 34).

This copy inside the repo is the canonical one (moved in from `V2 (updated)\managed-office-docs\` during Phase 0). Paths are relative to the repository root; app code is under `web/`. The project-wide map for coding agents is [`knowledge/index.md`](../../knowledge/index.md).

## What we are building

An operator builds simple 3D block models of managed-office property by hand (compound → building → tower → floor → unit), enters data at each level, and availability shows by colour with easy drill-down. The look and navigation follow the "Compound to Unit" reference (https://claude.ai/artifact/PviaGrqv8kAvMxKZx69oYS).

## Documents

| File | Contents |
|---|---|
| [01-brainstorm.md](01-brainstorm.md) | The idea, what the base code already gives us, the options considered |
| [02-architecture.md](02-architecture.md) | How the parts fit together, folders, data flow |
| [03-implementation-plan.md](03-implementation-plan.md) | Phases 0–6 and how each is checked |
| [04-base-code-changes.md](04-base-code-changes.md) | Every existing file touched, what changes, and why |
| [05-database-schema.md](05-database-schema.md) | New tables, access rules, draft SQL, rollback |
| [06-decisions-and-open-questions.md](06-decisions-and-open-questions.md) | What is decided, what is assumed, what still needs an answer |

## Decisions at a glance

| Topic | Decision |
|---|---|
| Where it lives | A new project type, "Managed office", inside the existing app |
| Drawing method | Plain SVG ported from the reference. No 3D library, no new dependency, no map location needed. Kept behind a boundary so Three.js could replace it later |
| Statuses | Available, Reserved, Occupied, Notice given (hatched red, no new hue), Blocked / fit-out, stored separately from residential statuses |
| What a unit is | Whole floor, part floor, suite, or open seating area. Seats are counts, not drawn desks |
| Unit data | Specs, asking rent and deposit, available-from, photos and documents are public; client, lease dates, notice, actual rent, deposit and seat occupancy are staff-only |
| Editor | Blank metric grid with preset shapes, plus tracing over an uploaded plan image |
| Audience | Editors and above see everything; viewers see all but leases; the public sees the model, availability and asking prices, and can enquire per unit |
| Look | Ivory brand palette only, no dark mode |
| Tests | Vitest (dev-only) for the maths library |

## Three rules that protect the existing product

1. Office data lives in new side tables linked one-to-one to existing rows. No existing column is changed or removed.
2. Office screens are new files. Existing pages get a small branch: "if this project is a managed office, show the office screen".
3. The new SVG renderer is used only by office projects. The existing map view and site-plan viewer are not touched.

## Phase 0 outcome

The repo now matches the live database: `supabase/migrations/20261123000000_baseline.sql` was generated from the live catalog and verified on a throwaway branch (all 17 fingerprint categories matched). The live database is reached through the `xplore-supabase` MCP server. See `knowledge/decisions/migrations-baseline.md`.
