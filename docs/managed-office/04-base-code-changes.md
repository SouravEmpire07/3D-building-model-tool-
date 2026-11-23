# 4. Changes to the base code, and why

All paths are under `web/`. Line numbers re-checked against `3d-office-view` on 23 Nov 2026 (after Phase 0).

## Principle

Add, don't alter. New behaviour goes in new files. An existing file is touched only to (a) register the new project type or (b) branch to an office screen.

## Existing files modified

### Registering the project type (ten places)

The list of project kinds (`plotted`, `apartment`, `villa`, `mixed`) is hard-coded in ten places. All ten must gain `managed_office`. Re-run `grep -rnE "\bmixed\b" web/app web/lib web/components` before starting to catch any new ones.

| # | File | Change | Flagged by compiler? |
|---|---|---|---|
| 1 | `types/db.ts` (line 12) | Add the kind to the type | — (this is the source) |
| 2 | `lib/limits.ts` (~44–48) | Add to the kinds map | Yes |
| 3 | `lib/seo/site.ts` (~35–39) | Add a label | Yes |
| 4 | `app/(public)/[company]/[project]/[identifier]/page.tsx` (~33–37) | Add the unit noun | Yes |
| 5 | `app/(admin)/admin/(dash)/company/page.tsx` (line 11) | Add a label | Yes |
| 6 | `components/admin/platform/record.ts` (16–22) | Add to the list | Yes |
| 7 | `components/admin/platform/CreateCompany.tsx` (~36–40) | Add to the list | Yes |
| 8 | `app/api/admin/companies/route.ts` (line 43) | Add to `KINDS` | **No** |
| 9 | `app/api/admin/companies/[id]/route.ts` (line 22) | Add to `KINDS` | **No** |
| 10 | `app/(admin)/admin/(dash)/projects/[id]/page.tsx` (line 26) | Add a label | Yes |

`app/(admin)/admin/(dash)/projects/page.tsx` (line 11) also has a label map; it is listed under "Branching" below.

**Why it matters:** a company on per-type limits is allowed zero projects of any kind missing from its limits. If places 8 and 9 are missed, staff cannot set an office allowance and an office project can never be published. The compiler will not warn about those two.

**Risk to residential:** none. Each is one added entry.

### Other type additions

| File | Change | Why |
|---|---|---|
| `types/db.ts` | Add `office` floor kind and its label; add the new table types. `FLOOR_KINDS` (the residential dropdown list) is left alone | Residential dropdowns must not offer "office" |

### Branching to office screens

| File | Change | Why | Risk |
|---|---|---|---|
| `components/admin/project/CreateProject.tsx` (`TYPES` at ~27–31, tiles rendered ~159) | Add a new "Managed office" tile to `TYPES`, leaving the disabled "Commercial" placeholder as it is; on create, also insert `office_projects` and set `map_view_enabled` to false | Entry point for operators | Low |
| `app/(admin)/admin/(dash)/projects/[id]/page.tsx` (after ~60) | If the project is a managed office, return `OfficeManage` before the residential code runs | Office gets its own manage screen | Low; the residential path is not edited |
| `app/(admin)/admin/(dash)/projects/page.tsx` (~10) | One label | Project list shows the type | None |
| `app/(public)/[company]/[project]/plan/page.tsx` (after ~53) | If managed office, render the office viewer | Public model at the existing address | Low |
| `app/(public)/[company]/[project]/page.tsx` (~77–95, 150) | Office wording: "Units" instead of "Homes" | Landing page copy | Low |

### Project rules

| File | Change | Why |
|---|---|---|
| `CLAUDE.md` | Describe the office module; record that SVG camera easing is allowed there | The rules file bans "canvas animation"; the office viewer animates an SVG camera, so the allowance should be written down |

## Existing files reused without change

`structure/useMutator.ts`, `GroupList.tsx`, `FileUpload.tsx`, `UnitMedia.tsx`, `ProjectFields.tsx`, `PublishPanel.tsx`, `LayerNav.tsx`, `DeleteProject.tsx`, `EnquiryForm.tsx`, `lib/storage.ts`, `lib/image-dims.ts`, `lib/admin.ts`, `components/map/map-theme.ts`.

## Existing files deliberately left alone

| File | Why not reuse it |
|---|---|
| `components/admin/StructureEditor.tsx`, `structure/BuildingPanel.tsx`, `structure/AddBuilding.tsx`, `structure/FloorList.tsx` | Built around sales phases, possession dates and generating flats by bedroom count |
| `structure/FootprintPad.tsx` | A small rectangle-only pad working in pixels |
| `components/admin/polygon/PolygonEditor.tsx` | Requires a background image, flips coordinates for Leaflet, has a bedrooms / facing form, writes `units.status` directly |
| `components/map/ProjectMap.tsx`, `components/site-plan/SitePlanViewer.tsx` | The residential viewers; office uses its own |

## New files

Listed by folder in [02-architecture.md](02-architecture.md): `types/office.ts`, `lib/office/`, `components/office/renderer/`, `components/office/viewer/`, `components/admin/office/`, one staff page and one API route, plus SQL migrations and a demo seed under `supabase/`.

## Database changes

Additive only; see [05-database-schema.md](05-database-schema.md). The single change to an existing table is in Phase 6: a guard trigger on `units` that only acts on rows belonging to office projects.

## Problems found in the base code

Found while reading; not caused by this work, but relevant to it.

| Finding | Effect on this work |
|---|---|
| Repo migrations do not match the live database (no migration creates `phases`; the seed inserts a dropped column) | Phase 0 exists to fix this before anything is applied |
| Replacing a site plan image rescales unit shapes but not tower footprints (`ProjectFields.tsx` ~122–157) | The office uploader rescales both together |
| `CLAUDE.md` named helper functions and files that no longer exist | Fixed in CLAUDE.md (Nov 2026); it now lists the real helpers: `private.is_staff`, `can_read_project`, `can_write_project`, `can_set_status` |
| `getProjectBundle` in `lib/queries.ts` loads shapes company-wide with a 10,000 cap | The office query loads by project instead |
| Documents attached through `UnitMedia` are publicly downloadable | Lease paperwork uses its own staff-only table and route |
