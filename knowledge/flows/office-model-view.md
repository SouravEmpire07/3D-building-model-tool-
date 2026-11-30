---
id: flows/office-model-view
type: flow
title: Office 3D model view (staff)
summary: Staff open a managed-office project's 3D view; the server loads the model by project, builds the scene, adds lease facts only for editors, and the client viewer drills compound → tower → floor → unit.
files:
  - web/app/(admin)/admin/(dash)/projects/[id]/office/page.tsx
  - web/server/office/repositories/office-model.repository.ts
  - web/server/office/services/office-model.service.ts
  - web/lib/office/scene.ts
  - web/components/office/viewer/OfficeViewer.tsx
  - web/components/office/renderer/svg-renderer.ts
tables: [public.projects, public.office_projects, public.buildings, public.floors, public.units, public.unit_shapes, public.office_units, public.office_leases]
depends_on: [modules/office, modules/lib-auth]
updated: 2026-11-30
---

# Office 3D model view

## Steps
1. **Open** — `OfficeManage` "Open 3D view" → `/admin/projects/{id}/office`. `requireMember()`; the project must be
   `managed_office` and the member's `projectRank` > 0, else 404.
2. **Load** — `getOfficeModel(officeModelRepository(db), id, { withPrivate: rank >= 2 })`. Every read is by project and
   paged 1,000 rows at a time; `unit_shapes` by unit ids in chunks of 200. RLS applies to the caller.
3. **Lease facts** — only when `withPrivate`: current leases (no start date counts as started) give each unit its client
   names and seats occupied. Viewers never get them (and RLS returns no lease rows to them anyway).
4. **Scene** — `buildScene` on the server: metres = px × `site_m_per_px`, rings CCW, levels ≥ 0, centred on the site.
5. **Viewer** — `OfficeViewer` fits the camera to the compound; taps resolve through `elementFromPoint`:
   tower → tower view (floor bars), plate or floor-list item → floor plan (yaw squares to the nearest 0°), unit → card.
   Escape = `back`; breadcrumb jumps to any level. A drag moves the model; right-drag or Shift + drag turns and tilts
   it; the wheel and a pinch zoom toward the pointer / finger midpoint, and a two-finger twist turns it (`panBy`,
   `orbitAt`, `zoomAt`, `keepInside` in `lib/office/projection.ts`; moves are kept over the site). Camera: overview ~33° down (`ELEV.compound` 0.58), tower ~36° (0.63), a drag can tilt down to ~26° (`ELEV_MIN`
   0.45); lowered from 40° / 43° / 35° on 30 Nov 2026 (owner: "a little lower"). The tree rules in `landscape.ts`
   derive their reach from `ELEV_MIN` (a lower camera sees less over buildings), so lowering it further needs no other change.
   Look (27 Nov 2026, `lib/office/facade.ts`): walls lit by one fixed sun, a glass band per floor that fades out below
   ~6 px on screen, light roofs with a parapet edge, soft ground shadows, sky gradient. Floors are painted bottom to top
   as walls → windows → plate; a hovered or tinted floor colours its walls, and a wall click opens its floor. True
   heights only — never scale z. Building detail (27 Nov 2026): each building gets a facade style automatically
   (`facadeStyle`: hotel / Hilton / Inn / Convention → stone, else a stable hash → blue glass, green glass or stone),
   a darker ground-floor lobby band, and — from ~12 px a floor (`detailAlpha`) — glass frames every ~3 m
   (`mullionsAlong`) and 2–3 roof plant boxes (`roofBoxes`). Coloured floors keep exact colours, no glass or frames.
   Landscaping (30 Nov 2026, `lib/office/landscape.ts`): the buildings stand on a pale lawn with paved aprons, roads
   (Manyata: the real ones from OpenStreetMap via `office_projects.site_roads`, credited on screen; otherwise one
   generated perimeter road, never across a building) and up to 1,200 trees that buildings hide or overlap
   correctly from every side. Trees appear from the first zoom step (hidden while tiny), so the overview stays as
   fast as before; roads are drawn at their exact foreshortened width.
6. **Live status** (Phase 6) — the page passes `liveProjectId`; `useOfficeLiveStatus` applies office_units UPDATEs
   from other people as they happen (see [office-public-view](office-public-view.md) step 7). The override map resets
   when the server sends a new scene (e.g. after this user's own status change), so the server value wins. Lease
   facts and suggestions are not live; they refresh on the next load.

## Failure cases
- No `office_projects` row → 404. No drawable towers → a "No towers have been drawn" message instead of an empty stage.
- A tower without footprint or floors, a unit without a shape, basements → silently left out of the picture.
