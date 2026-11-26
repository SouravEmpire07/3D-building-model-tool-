# Phase 6 — Live status and hardening

Status: draft for the owner's approval (25 Nov 2026). Branch `3d-office-view`.
Builds on Phases 2 (viewer, scene), 4 (status, sync trigger) and 5 (public view); plan `docs/managed-office/03-implementation-plan.md`.

## Intent

When a unit's office status changes, every open 3D view of that project — staff and public — shows it without a
reload, and no screen outside the office tools can put a unit's residential status out of step with its office status.

## Goals

1. **Live status.** Office-unit status changes reach open 3D views (staff `/admin/projects/{id}/office` and public
   `/{project}/plan`) within a few seconds: the unit's colour, the floor selector bars and the floor counts update in place.
2. **Guard.** The database refuses any direct change to `units.status` of a unit in a `managed_office` project; only the
   `office_units_sync_unit_status` trigger (office status → residential status) may change it.
3. **Residential screens closed for offices.** `/admin/projects/{id}/inventory` and `/mapping` redirect an office project
   to its office manage screen `/admin/projects/{id}`.
4. **Notes** in `CLAUDE.md` (and the knowledge base) for the realtime publication, the guard and the closed screens.

## Non-goals

- Live updates for residential units (owner, 25 Nov: office units only — publishing `units` would change production
  behaviour immediately, since the shared database serves production and its site view already subscribes to `units`).
- Live arrival of new, deleted or reshaped units, or changed asking terms (a reload shows them). Only status is live.
- Refreshing the staff page's lease-based suggestions live (they catch up on the next load).
- Fixing Phase 4/5 deferred minors.

## Anti-goals

- Any lease or other staff-only data in a realtime message (only `office_units` is published; it holds public facts).
- A residential project's screens or live behaviour changing in any way.
- A guard that blocks the office tools themselves (status menu, editor, seed, the Manyata split pattern).
- The public plan page becoming dynamic.

## Constraints

- Shared live database = production: the publication change and the guard take effect on production at once. Both are
  safe there: production code never subscribes to `office_units`, and no production screen edits office units
  (production does not know office projects; Manyata is a draft).
- Client components use `createBrowserClient()`; realtime RLS applies per subscriber (anon sees published projects only).
- No new dependencies; office code layered (pure rules in `lib/office`, tests in Vitest node env).

## Approaches considered

| | Live status | Trade-off |
|---|---|---|
| **Chosen** | Subscribe per project to `office_units` UPDATE; patch the scene in the browser | Instant; works on the static public page |
| | Reload / `router.refresh()` on each change | Public page is pre-built (ISR 5 min) — a refresh returns the same stale copy |
| | Poll every few seconds | Not live; wasteful |

| | Guard | Trade-off |
|---|---|---|
| **Chosen** | DB trigger on `units` + redirect the residential Inventory/Mapping pages for offices | Protects every path; staff never meet a failing table |
| | DB trigger only | Matches the plan's check literally but leaves a mostly-failing screen that can still edit area/price |

## Decisions

| # | Decision | By |
|---|---|---|
| L1 | Publish `office_units` only to `supabase_realtime` | Owner |
| L2 | Guard = DB rule + residential Inventory/Mapping redirect for office projects | Owner |
| L3 | The guard is proved by a direct editor-role update attempt (rolled back), not through the hidden table | My call |
| L4 | Pure `applyLiveStatus(scene, overrides)` recomputes unit status and floor tallies; the viewer keeps an override map | My call |
| L5 | One subscription per open viewer, channel `office-{projectId}`, filter `project_id=eq.{id}`, event UPDATE only | My call |
| L6 | Fresh public load: office writes rebuild the public pages on demand (`revalidatePath` of the internal `/{company}/{project}`, `/plan` and the unit pages' route) so a new visitor opens the current status | Owner (after the builder check) |
| L7 | That rebuild runs after **every** successful office write action (status, units, shapes, details, towers, site), not only status — a new unit or changed rent should not wait 5 minutes either | My call (after the builder check) |
| L8 | A unit that closes for enquiries while its form is open keeps the form and the typing, shows "This unit is no longer open for enquiries." and disables Send; a unit that opens mid-view gets its Enquire button | My call (after the builder check) |

## The design

- **Migration** `office_realtime_and_status_guard`:
  - `alter publication supabase_realtime add table public.office_units;`
  - `private.units_guard_office_status()` BEFORE UPDATE OF status ON `units`: when `new.status is distinct from
    old.status`, the unit's project is `managed_office`, and `pg_trigger_depth() = 1` (not fired from the sync trigger),
    raise `OFFICE:status_via_office` (P0001). Runs for every role (the seed and one-off scripts as `postgres` must also
    go through `office_units`); the Manyata split never changed `units.status`.
- **Rule** `lib/office/live-status.ts`: `applyLiveStatus(scene, overrides: Record<unitId, OfficeStatus>): Scene` —
  returns a new scene with those units' status replaced and each affected floor's `tally` recomputed; unknown ids
  ignored; same object back when nothing changes.
- **Hook** `components/office/viewer/useOfficeLiveStatus.ts` (client): subscribes as above, accepts only rows of this
  project with a valid `office_status`, keeps `Record<unitId, OfficeStatus>`, unsubscribes on unmount.
- **Viewer**: `OfficeViewer` gets `liveProjectId?: string`; it applies `applyLiveStatus` before rendering, so the plan,
  floor bars, card and legend all read the live status. Staff page passes its project id; `PublicOfficeShell` passes its
  project id too (the public card still gets no status menu — `projectId`/`canSetStatus` stay unset there).
- **Service mapping**: the editor/status services map `OFFICE:status_via_office` to "Change an office unit's status from
  the office screens."
- **Public rebuild (L6/L7)**: the office actions' shared `act()` wrapper, after a successful write, revalidates the
  project's public pages: `revalidatePath(path)` for `/{companySlug}/{projectSlug}` and `…/plan` (as built — a typed `'layout'` call matched nothing; the internal route behind the
  proxy rewrite; covers landing, `/plan` and unit pages). Company and project slugs are read server-side from the
  project id. Writes made outside the office tools (direct SQL) still wait for the 5-minute refresh.
- **Card (L8)**: while the enquiry form is open and the unit's live status leaves available/notice, the form stays with
  the visitor's text, a line "This unit is no longer open for enquiries." appears and Send is disabled; Close works.
- **Redirect**: the inventory and mapping server pages `redirect('/admin/projects/{id}')` when `kind = managed_office`.

## Checks (definition of done)

- Two browsers on the same office project (staff + public, published throwaway project per decision 34): a status change
  in one appears in the other without reload, colour and floor bar both.
- As an editor (role `authenticated` with that member's claims, rolled back): a bulk `units.status` update on an office
  unit is refused with `OFFICE:status_via_office`; changing `office_units.office_status` still updates `units.status`.
- A residential project's inventory bulk status edit still works (rolled-back check) and its site view is unchanged.
- `/admin/projects/{officeId}/inventory` and `/mapping` land on the office manage screen.
- Realtime message for an unpublished project does not reach an anonymous browser.
- After a status change in the office tools, a fresh load of the public plan page shows the new status at once.
- An open enquiry form on a unit that becomes occupied keeps the typing, shows the notice and disables Send.
- Tests, typecheck, build (public pages still `●`), strict knowledge check; `CLAUDE.md` and knowledge updated.

## Left to the builder

Hook internals (reconnect handling beyond the client library's own), how the override map is cleared when the server
scene changes, test fixture shapes.
