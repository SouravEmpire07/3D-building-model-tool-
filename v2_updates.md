PDIM XPLORE — V2 Refactor Plan
================================
Scope: Multi-project NAVA landing, project-specific hero, in-map site plan, admin geo-referencing tool.
Status: Planning complete. Implementation not started.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DECISIONS LOG
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- Plot detail on click: sidebar (desktop) / bottom sheet (mobile) — same as current behaviour, no change
- Site plan routes: removed entirely (dead routes deleted, no fallback)
- Zoom threshold for site plan layer: ~16–17 (tune after first test run)
- Projects shown on NAVA landing: all is_published projects from DB (dynamic, not hardcoded)
- Geo bounds storage format: MapLibre 4-corner array [[lng,lat],[lng,lat],[lng,lat],[lng,lat]] (NW→NE→SE→SW)
- Pixel coords in DB: unchanged — conversion pixel→lat/lng happens at render time using geo_bounds

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
WHAT CHANGES PER PROJECT IN THE HERO
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Three image types drive the hero (all uploaded via admin, stored in DB):

1. hero_image_url       Central aerial photo inside the 3D plane rectangle
                        Currently hardcoded: /images/center-image.jpg
                        Stored on: projects.hero_image_url

2. tile_images (JSONB)  Six surrounding parallax tiles that zoom outward on scroll
                        Currently hardcoded: /images/surrounding-image-1..6.jpg
                        Stored on: projects.tile_images  (array of up to 6 URLs)

3. Site plan crossfade  Already on phases.site_plan_image_url — no change needed
                        This crossfades into the plane face during scroll

4. Project name         Already on projects.name — already wired in (projectName prop)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 1 — DB SCHEMA CHANGES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Two migrations via Supabase MCP.

Migration A — projects table:
  ALTER TABLE projects
    ADD COLUMN hero_image_url  TEXT,
    ADD COLUMN tile_images     JSONB DEFAULT '[]'::jsonb;

  hero_image_url  → URL of the central aerial/plane image
  tile_images     → JSON array of up to 6 image URLs for parallax tiles
                    e.g. ["https://...1.jpg","https://...2.jpg",...]

Migration B — phases table:
  ALTER TABLE phases
    ADD COLUMN geo_bounds JSONB;

  geo_bounds → MapLibre 4-corner coords for georeferencing the site plan image
               Format: [[lng,lat],[lng,lat],[lng,lat],[lng,lat]]
               Order:  NW → NE → SE → SW
               null = not yet georeferenced (site plan layer won't render)

Storage buckets needed (already exist, just confirming paths):
  hero-images  bucket (public) — hero_image_url assets
  OR reuse thumbnails bucket — TBD with user

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 2 — ADMIN: PROJECT IMAGE UPLOADS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
File: web/components/admin/ProjectForm.tsx
File: web/app/(admin)/admin/projects/new/page.tsx
File: web/app/(admin)/admin/projects/[id]/page.tsx

Add upload sections to the project create/edit form:

  [Hero / Aerial Image]
    Single image upload → stored to Supabase Storage
    Saves URL to projects.hero_image_url
    Preview shown after upload

  [Surrounding Tile Photos]
    Up to 6 image uploads (slot 1–6)
    Each slot shows a preview thumbnail
    Saves URL array to projects.tile_images
    Slots can be filled in any order; unfilled slots fall back to placeholder

Upload flow (existing pattern — no server passthrough):
  POST /api/storage/upload-url → signed upload URL
  Browser PUTs directly to Supabase Storage
  URL saved to DB via browser Supabase client

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 3 — ADMIN: GEO-REFERENCING TOOL ("PIN TO MAP")
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
File: web/components/admin/LandmarkMapPicker.tsx (adapt or new component)
File: web/app/(admin)/admin/projects/[id]/phases/[phase_id]/page.tsx

Trigger: "Pin to Map" button on the phase admin page.
Only available if phase.site_plan_image_url is set.

Tool behaviour:
  1. Opens a full-screen MapLibre map centered on project.latitude/longitude
  2. The phase's site_plan_image_url is rendered as a DOM <img> overlay
     positioned absolutely over the map canvas at initial center
  3. Admin can:
       — Drag the image to reposition it over the real site footprint
       — Use resize handles (corners) to scale the image to match the site size
       — The image opacity is set to ~0.7 so the map tiles show through
  4. On "Confirm Placement":
       — The four corner pixel positions of the image (screen coords) are
         converted to lat/lng using MapLibre's map.unproject(pixelPoint)
       — Result is stored as [[lng,lat],[lng,lat],[lng,lat],[lng,lat]]
         (NW → NE → SE → SW order matching MapLibre image source spec)
       — Saved to phases.geo_bounds via Supabase browser client
  5. On "Clear": sets geo_bounds to null, disables site plan layer

Note: No rotation support in v2. Image is placed axis-aligned. Can add later.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 4 — NEW NAVA LANDING PAGE AT "/"
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
File: web/app/(public)/page.tsx  ← rewrite entirely

Server Component. Fetches all is_published projects ordered by created_at.
Renders a project selector grid/list. No GSAP. Minimal animation (CSS only).

Each project card shows:
  — projects.thumbnail_url (already exists on projects table)
  — projects.name
  — projects.slug (used to build href)

Clicking a card navigates to: /project/[slug]

Design: follows docs/uiux-flow.md and docs/Design/ references.
No component library. Full-bleed cards or clean grid layout.

If zero published projects: show a holding message.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 5 — HERO MOVES TO /project/[slug]
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
New file: web/app/(public)/project/[slug]/page.tsx  ← replace the old site plan page
File:     web/components/map/BrochureSection.tsx    ← update props
File:     web/components/map/LandingClient.tsx      ← update props

Server Component fetches project by slug:
  projects.name, hero_image_url, tile_images, thumbnail_url, slug

Passes to BrochureSection:
  projectName     → projects.name
  heroImageUrl    → projects.hero_image_url  (replaces hardcoded HERO_PHOTO)
  tilePhotos      → projects.tile_images     (replaces hardcoded PLACEHOLDER_PHOTOS)
  sitePlanImageUrl → first published phase's site_plan_image_url (for crossfade)
  projectSlug     → projects.slug

BrochureSection changes:
  — Remove HERO_PHOTO and PLACEHOLDER_PHOTOS constants
  — Accept heroImageUrl prop, use as src for the central plane image
  — Accept tilePhotos prop (already wired via photos prop, clean it up)
  — "XPLORE THE MAP" button navigates to /map?project=[slug]  (was /map)

404 if project not found or not published.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 6 — MAP PRE-SELECTION
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
File: web/app/(public)/map/page.tsx  (or wherever /map route lives)
File: web/components/map/MaplibreMap.tsx (or MaplibreMapClient.tsx)

/map accepts optional query param: ?project=[slug]

On load, if ?project is present:
  — Find the matching project pin
  — Fly to its coordinates (map.flyTo)
  — Immediately open its side panel (same as clicking the pin manually)
  — Pin renders in its active/selected state
  — Other project pins remain visible but idle

If no ?project param: map loads in default state (same as current).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 7 — IN-MAP SITE PLAN LAYER AT HIGH ZOOM
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
File: web/components/map/MaplibreMap.tsx (or MaplibreMapClient.tsx)
New file: web/components/map/SitePlanLayer.tsx  (encapsulates layer logic)
New file: web/components/map/PhaseToolbar.tsx   (toolbar UI)

Trigger: map zoom >= 16 AND a project is active (pre-selected or clicked)

Toolbar (appears below header when triggered):
  — Phase filter tabs: one tab per phase for the active project
  — Tab shows phase name or display_order
  — Switching tab swaps the site plan layer to the selected phase
  — Additional tools (labels, legend) can be added here later

Site plan image layer:
  — Fetch the active phase's site_plan_image_url and geo_bounds
  — If geo_bounds is null: skip (no layer rendered)
  — Add MapLibre image source:
      map.addSource('site-plan', {
        type: 'image',
        url: phase.site_plan_image_url,
        coordinates: phase.geo_bounds  // [[lng,lat] × 4]
      })
  — Add raster layer above tiles, below plot polygons:
      map.addLayer({ id: 'site-plan-layer', type: 'raster', source: 'site-plan' })

  On zoom < 16: remove the source and layer, hide toolbar
  On phase switch: remove old source/layer, add new ones for selected phase
  On project change: remove all, re-evaluate for new active project

Plot polygon layer:
  — Fetch plots for the active phase (id, plot_identifier, status, polygon_coordinates)
  — Convert each plot's polygon_coordinates from pixel → lat/lng:

      Pixel-to-LatLng conversion (using geo_bounds):
        geo_bounds gives us the real-world corners of the image.
        NW corner = top-left pixel (0, 0)
        NE corner = top-right pixel (imageWidth, 0)
        SW corner = bottom-left pixel (0, imageHeight)
        SE corner = bottom-right pixel (imageWidth, imageHeight)

        For any pixel [px, py]:
          lngFraction = px / imageWidth
          latFraction = py / imageHeight
          lng = lerp(NW.lng, NE.lng, lngFraction)
          lat = lerp(NW.lat, SW.lat, latFraction)

        (Stored in a helper: web/lib/geo-coords.ts)

  — Build GeoJSON FeatureCollection from converted polygons
  — Add as MapLibre source type 'geojson'
  — Add two layers:
      fill layer:    colour by status (available #22c55e / booked #ef4444 / blocked #9ca3af)
                     opacity 0.35
      outline layer: same colour, opacity 0.85, line-width 1.5

  On plot hover: increase fill opacity to 0.55, cursor: pointer
  On plot click: open sidebar / bottom sheet with plot details (step 8)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 8 — PLOT CLICK → SIDEBAR / BOTTOM SHEET
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Behaviour: same as current plot detail page content, same panel UX.
Desktop: sidebar (right panel, same as existing SidePanel.tsx pattern)
Mobile:  bottom sheet (same as existing BottomSheet.tsx pattern)

When a plot polygon is clicked on the map:
  — Identify plot by feature property (plot_identifier + phase_id)
  — Fetch full plot data: images, charges, documents, 360 url, etc.
  — Open sidebar/bottom sheet with the same components currently used
    on the plot detail page: Gallery, PricingBreakdown, DocumentList,
    Tour360, WhatsappShare, SiteVisitForm
  — Closing the panel deselects the plot (polygon returns to normal state)

No new route navigation. No new page. Entirely within the map page.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STEP 9 — REMOVE DEAD ROUTES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Delete entirely:
  web/app/(public)/project/[slug]/phase/               ← whole directory
    phase/[order]/page.tsx                             ← Leaflet site plan viewer
    phase/[order]/plot/[identifier]/page.tsx           ← plot detail page

  web/components/site-plan/SitePlanViewer.tsx          ← Leaflet viewer (replaced)
  web/components/site-plan/PlotPolygon.tsx             ← Leaflet polygon (replaced)
  web/components/site-plan/FilterBar.tsx               ← Leaflet filter (replaced by PhaseToolbar)

Keep (still used by admin polygon editor):
  web/components/site-plan/admin/PolygonEditor.tsx

Keep (still used by map page):
  web/lib/leaflet-coords.ts  ← keep until polygon editor is also migrated (v3 scope)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
IMPLEMENTATION ORDER
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. Step 1   DB migrations (foundation for everything)
2. Step 2   Admin image uploads (needed before hero can be tested with real data)
3. Step 3   Admin geo-referencing tool (needed before site plan layer works)
4. Step 4   NAVA landing page at /


done
5. Step 5   Hero at /project/[slug] (replaces old site plan route)
6. Step 6   Map pre-selection via ?project= param
7. Step 7   In-map site plan layer + phase toolbar + plot polygons
8. Step 8   Plot click → sidebar/bottom sheet (wires into step 7 click handler)
9. Step 9   Delete dead routes (do last, after everything above is verified working)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
NEW FILES CREATED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
web/app/(public)/page.tsx                              ← rewritten (NAVA landing)
web/app/(public)/project/[slug]/page.tsx               ← rewritten (hero, was site plan)
web/components/map/SitePlanLayer.tsx                   ← MapLibre site plan image + polygon layers
web/components/map/PhaseToolbar.tsx                    ← phase filter tabs toolbar
web/lib/geo-coords.ts                                  ← pixel-to-latlng conversion helper

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
FILES MODIFIED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
web/components/map/BrochureSection.tsx                 ← remove hardcoded images, accept props
web/components/map/LandingClient.tsx                   ← update props signature
web/components/map/MaplibreMap.tsx (or MaplibreMapClient.tsx)
                                                       ← ?project pre-selection + zoom listener
                                                          + site plan layer trigger
web/components/admin/ProjectForm.tsx                   ← add hero + tile image upload sections
web/app/(admin)/admin/projects/new/page.tsx            ← pass new fields
web/app/(admin)/admin/projects/[id]/page.tsx           ← pass new fields
web/app/(admin)/admin/projects/[id]/phases/[phase_id]/page.tsx
                                                       ← add "Pin to Map" button + tool
web/types/database.ts                                  ← regenerate after migrations

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
FILES DELETED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
web/app/(public)/project/[slug]/phase/[order]/page.tsx
web/app/(public)/project/[slug]/phase/[order]/plot/[identifier]/page.tsx
web/components/site-plan/SitePlanViewer.tsx
web/components/site-plan/PlotPolygon.tsx
web/components/site-plan/FilterBar.tsx

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
OPEN ITEMS / DEFERRED TO V3
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- Image rotation in the geo-referencing tool (v2 is axis-aligned only)
- Migrating the polygon editor (PolygonEditor.tsx) from Leaflet to MapLibre
- Mobile UX for the geo-referencing tool (admin-only, deprioritised)
- Zoom threshold fine-tuning (set after first live test)
- Storage bucket naming for hero/tile images (confirm with user before Step 2)
