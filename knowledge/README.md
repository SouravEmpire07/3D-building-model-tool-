---
id: README
type: guide
title: How this knowledge base is written
summary: Format rules for every file in knowledge/, and how the checker enforces them.
files: [knowledge/check.mjs]
updated: 2026-11-23
---

# How this knowledge base is written

`knowledge/` is a map of the whole app for an AI coding agent (and people). Start at
[index.md](index.md). Each file is small and describes one thing; the header links it to
the code and to other files, so the base can be walked like a graph instead of grepping.

## File kinds and places

| `type` | Folder | One file per |
|---|---|---|
| `module` | `modules/` | an area of code with one job (a route group, a component folder, a lib) |
| `table` | `tables/` | a table in `public` (`archive` is one file) |
| `flow` | `flows/` | an action traced end to end, screen → code → database → back |
| `decision` | `decisions/` | a rule that is not obvious from the code, and why |
| `guide` | root | this file |

## Header (YAML front matter, required)

```yaml
---
id: modules/admin-structure        # = path inside knowledge/ without .md
type: module                       # module | table | flow | decision | guide
title: Structure editor            # short name
summary: One line saying what it does.
pattern: old                       # data access: old = component calls Supabase directly;
                                   # layered = screen → action → service → repository;
                                   # server = server component / API route only; none
files: [web/components/admin/structure/]   # repo-relative; a trailing / means a folder
tables: [public.blocks, public.buildings]  # schema.table
depends_on: [modules/lib-supabase]         # ids this one needs
used_by: [flows/structure-editing]         # ids that need this one
updated: 2026-11-23
---
```

Lists may be inline (`[a, b]`) or block (`- a`). Empty lists may be omitted.

## Open Knowledge Format (OKF)

This folder is an [OKF v0.3](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md)
bundle: one Markdown file per concept, a YAML header with `type`, and plain relative Markdown links as the graph.
The fields above (`id`, `summary`, `files`, …) are our own extension keys, which OKF allows. Two OKF rules matter:

- Headers must be valid **YAML**: a value containing `: ` (or ending in `:`) must be wrapped in double quotes.
- `index.md` (the root map, with the bundle header `okf_version: "0.3"`, `title`, `description`) and `log.md` are
  reserved names — never use them for a page.

`node knowledge/check.mjs` enforces both. With `--strict` it also requires every file under `web/app`, `web/components`,
`web/lib`, `web/types` and `web/server` to be covered by some page's `files`, and every migration in
`supabase/migrations/` to be listed in some page's `files`.

## Body

- **Module:** Purpose · Key files (file → job) · Data access (tables, client used, read/write) ·
  Invariants and gotchas · Entry points.
- **Table:** Purpose · Notable columns (not the full list — the baseline migration and the live
  database are the source for columns) · Relationships · Access (RLS by role) · Triggers ·
  Written by / read by.
- **Flow:** numbered steps, each naming the file and function, the table touched and the
  rule (policy, trigger, check) that applies; then failure cases.
- **Decision:** Rule · Why · Where it is enforced.

Write facts that are slow to rediscover: invariants, who may do what, why something is odd.
Do not paste code. Point at `file:line` only when the line is stable.

## Keeping it true

- Update the files a change touches in the same commit as the change.
- Every phase of work ends with `node knowledge/check.mjs` passing.
- The checker fails on: a missing header field, an `id` that does not match its path, a `files`
  path that does not exist, a `tables` entry with no table file, an unknown id in `depends_on` /
  `used_by`, a broken relative link. It warns about source files under `web/` that no module
  lists (`--strict` makes that fail too).
