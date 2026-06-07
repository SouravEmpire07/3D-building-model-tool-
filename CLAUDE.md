PDIM Platform — Claude Code Reference
Property inventory website for NAVA by Xsquared.
Public-facing site (domain.com) + Admin dashboard (admin.domain.com).
Built with Next.js 16 (App Router), Supabase, MapLibre GL JS, Leaflet, GSAP.
Full SDLC documentation lives in /docs. Read the relevant doc before
working on any feature area. This file is the quick-reference layer.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CRITICAL RULES — READ BEFORE WRITING ANY CODE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
These are non-negotiable. No exceptions.

NEVER use Three.js, WebGL, or canvas-based animation.
Animation library: GSAP + ScrollTrigger + Lenis. Period.
NEVER store the Supabase session access_token in localStorage or
sessionStorage. After OTP verification it lives in React state only.
NEVER expose SUPABASE_SERVICE_ROLE_KEY in any client-side code.
It is server-only. Use NEXT_PUBLIC_ prefix only for SUPABASE_URL,
SUPABASE_ANON_KEY, MAPTILER_KEY.
NEVER block lead submission on CRM push failure.
Save to DB first. CRM push is fire-and-forget with 5s timeout.
The cron job at /api/cron/retry-crm handles failures.
Plot status is EXACTLY one of: 'available' | 'booked' | 'blocked'
No other values. Status colors are locked:
available → #22c55e
booked    → #ef4444
blocked   → #9ca3af
ALL /admin/* routes MUST be protected by Supabase Auth middleware.
The middleware at /middleware.ts handles this. Never skip it.
Polygon coordinates in the DB are stored as [[x, y], ...] JSONB.
NOT [[lat, lng]]. Leaflet CRS.Simple uses latLng(y, x).
ALWAYS use the conversion helpers in lib/leaflet-coords.ts.
No Shadcn UI. No component libraries. All UI is custom.
Follow the design system in docs/uiux-flow.md and docs/Design/.
File uploads NEVER pass through Vercel/Next.js servers.
Always use signed upload URLs → direct browser-to-Supabase upload.
The Admin panel at admin.domain.com is a UTILITY tool.
No GSAP animations. No Lenis scroll. Functional micro-interactions
only. Admins are power users — performance over aesthetics.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
TECH STACK
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Framework:      Next.js 16, App Router, TypeScript, Tailwind CSS v4
Database:       Supabase PostgreSQL (with RLS policies)
Auth:           Supabase Auth — admin (email+pw) + public OTP (phone)
Storage:        Supabase Storage
Realtime:       Supabase Realtime (site plan plot status + admin tool)
Public map:     MapLibre GL JS + Maptiler tiles (NEXT_PUBLIC_MAPTILER_KEY)
Directions:     Maptiler Directions API (same key, driving route overlay)
Site plan map:  Leaflet.js with CRS.Simple (image map)
Animation:      GSAP + @gsap/react + ScrollTrigger + Lenis
360 tour:       Pannellum.js
OTP:            Supabase Auth phone OTP (Twilio configured in Supabase
                dashboard — NOT in this codebase as env vars)
Package mgr:    pnpm
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
FILE STRUCTURE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
/
├── CLAUDE.md
├── images/                    All the images and visual docs to be used in the website
│
├── docs/
│   ├── db-schema.md           Full database schema with all fields
│   ├── api-design.md          All API route contracts (input/output)
│   ├── uiux-flow.md           Every screen, state, and transition   
│   └── design/                 contains the design from claude design (all pictures are placeholders)
│       ├── README.md           Explains the folders
│       └── project/            the `PDIM XPLORE` project files (HTML prototypes, assets, components)
│
├── app/
│   ├── (public)/              Route group: public site
│   │   ├── layout.tsx         Navbar + Lenis scroll init + GSAP context
│   │   ├── page.tsx           Landing — hero video + MapLibre map
│   │   └── project/[slug]/
│   │       ├── page.tsx       Site plan — phase 1 (default)
│   │       ├── phase/[order]/
│   │       │   ├── page.tsx   Site plan — specific phase
│   │       │   └── plot/[identifier]/
│   │       │       └── page.tsx  Plot detail
│   │
│   ├── (admin)/               Route group: admin dashboard
│   │   └── admin/
│   │       ├── login/page.tsx
│   │       ├── layout.tsx     Admin shell with sidebar
│   │       ├── projects/page.tsx
│   │       ├── projects/new/page.tsx
│   │       ├── projects/[id]/page.tsx
│   │       ├── projects/[id]/phases/[phase_id]/
│   │       │   ├── mapping/page.tsx   Polygon tool
│   │       │   └── plots/page.tsx     Plot management
│   │       ├── leads/callbacks/page.tsx
│   │       └── leads/site-visits/page.tsx
│   │
│   ├── api/
│   │   ├── leads/callback/route.ts
│   │   ├── leads/site-visit/route.ts
│   │   ├── storage/upload-url/route.ts
│   │   └── cron/retry-crm/route.ts
│   │   (OTP is client-side via Supabase Auth — no /api/otp/* routes)
│   │
│   └── layout.tsx             Root layout (fonts only)
│
├── components/
│   ├── map/                   MapLibre GL JS components (public landing)
│   │   ├── MaplibreMap.tsx
│   │   ├── ProjectPin.tsx
│   │   ├── SidePanel.tsx      Desktop: slides from right
│   │   ├── BottomSheet.tsx    Mobile: slides from bottom
│   │   └── LandmarkRoute.tsx  Maptiler Directions route overlay
│   │
│   ├── site-plan/             Leaflet components
│   │   ├── SitePlanViewer.tsx Public viewer (read-only polygons)
│   │   ├── PlotPolygon.tsx    Individual polygon with status color
│   │   ├── FilterBar.tsx      Size + facing filter with dimming
│   │   └── admin/
│   │       └── PolygonEditor.tsx Admin draw/edit/view tool
│   │
│   ├── plot/                  Plot detail components
│   │   ├── Gallery.tsx
│   │   ├── Tour360.tsx        Pannellum wrapper (lazy loaded)
│   │   ├── PricingBreakdown.tsx  Accordion
│   │   ├── DocumentList.tsx   PDF viewer + download
│   │   └── WhatsappShare.tsx
│   │
│   ├── forms/                 Shared form components
│   │   ├── EntryPopup.tsx     Session-gated callback popup
│   │   ├── SiteVisitForm.tsx
│   │   ├── OtpField.tsx       Reusable OTP input + verify flow
│   │   └── PhoneInput.tsx     E.164 formatted phone input
│   │
│   ├── admin/                 Admin-only components
│   │   ├── ProjectForm.tsx
│   │   ├── PhaseForm.tsx
│   │   ├── PlotList.tsx
│   │   ├── PlotForm.tsx
│   │   ├── BulkPricingModal.tsx
│   │   ├── LandmarkManager.tsx
│   │   └── FileUpload.tsx     Signed URL upload component
│   │
│   └── ui/                    Base UI primitives
│       ├── Button.tsx
│       ├── Input.tsx
│       ├── Modal.tsx
│       └── Toast.tsx
│
├── lib/
│   ├── supabase/
│   │   ├── client.ts          Browser client (use in components/hooks)
│   │   ├── server.ts          Server client (use in API routes/RSC)
│   │   └── middleware.ts      Auth session helpers
│   ├── crm.ts                 CRM push abstraction (stub until creds arrive)
│   └── leaflet-coords.ts      Coordinate conversion helpers
│
├── types/
│   └── database.ts            Auto-generated from Supabase schema
│                              Run: supabase gen types typescript > types/database.ts
│
└── middleware.ts              Next.js middleware — protects all /admin/* routes
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DATABASE — QUICK REFERENCE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Full schema with all fields: docs/db-schema.md
TypeScript types: types/database.ts (auto-generated)
Key tables and their primary identifiers:
projects        id (uuid), slug (unique text), is_published (bool)
phases          id, project_id FK, display_order (int) ← used in URLs
plots           id, phase_id FK, plot_identifier (text, unique per phase)
plot_images     id, plot_id FK, display_order (int)
plot_documents  id, plot_id FK, display_name (text), file_url (text)
plot_charges    id, plot_id FK, charge_type ('percentage'|'flat'), value
landmarks       id, project_id FK, latitude, longitude
callback_leads  id, pushed_to_crm (bool)
site_visit_bookings  id, project_id (nullable), plot_id (nullable)
admins          id = Supabase auth.users.id
URL routing uses:
/project/[slug]              ← projects.slug
/phase/[order]               ← phases.display_order
/plot/[identifier]           ← plots.plot_identifier
Polygon storage format:
[[x, y], [x, y], ...]   JSONB in plots.polygon_coordinates
x = horizontal pixel from left edge of site plan image
y = vertical pixel from top edge of site plan image
Trigger on plots: update status_changed_at whenever status changes.
Created in migration. Do not replicate in application code.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
API ROUTES — QUICK REFERENCE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Full contracts with request/response shapes: docs/api-design.md
OTP is handled entirely client-side via Supabase Auth:
  supabase.auth.signInWithOtp({ phone })          ← sends SMS
  supabase.auth.verifyOtp({ phone, token, type:'sms' }) ← returns session
  session.access_token is the verification_token passed to lead routes

POST /api/leads/callback      { name, phone, verification_token, ...opts }
POST /api/leads/site-visit    { name, phone, verification_token, date, ...opts }
POST /api/storage/upload-url  { bucket, path, content_type } → { upload_url, public_url }
POST /api/cron/retry-crm      Header: Authorization: Bearer CRON_SECRET
Authentication rules:
Lead routes: verification_token validated via supabase.auth.getUser(token)
             phone in token must match phone in request body
Admin routes (/api/storage/): Supabase session required
Cron route (/api/cron/): CRON_SECRET header required
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ENVIRONMENT VARIABLES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Client-safe (NEXT_PUBLIC_ prefix):
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
NEXT_PUBLIC_MAPTILER_KEY         Set URL restrictions in Maptiler dashboard
Server-only (NEVER use in client code):
SUPABASE_SERVICE_ROLE_KEY        Bypasses RLS. Only in API routes.
CRM_API_BASE_URL                 TBD — stub in crm.ts with TODO
CRM_API_KEY                      TBD
CRON_SECRET                      Random string for cron route auth
Note: Twilio is configured inside the Supabase dashboard
(Authentication → Providers → Phone) — NOT as env vars here.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SUPABASE PATTERNS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// In Server Components and API routes:
import { createServerClient } from '@/lib/supabase/server'
const supabase = createServerClient()
// In Client Components and hooks:
import { createBrowserClient } from '@/lib/supabase/client'
const supabase = createBrowserClient()
// Admin data mutations (project/plot CRUD):
// Use browser client directly — RLS handles auth
// No API routes needed for basic CRUD
// File upload pattern (always):
// 1. POST /api/storage/upload-url → get signed upload_url
// 2. PUT file directly from browser to Supabase Storage
// 3. Save public_url to DB via browser Supabase client
// Files NEVER pass through Next.js/Vercel servers
// Realtime subscription (site plan):
const channel = supabase
.channel(phase-${phaseId})
.on('postgres_changes', {
event: 'UPDATE',
schema: 'public',
table: 'plots',
filter: phase_id=eq.${phaseId}
}, handleUpdate)
.subscribe()
// Always return () => supabase.removeChannel(channel) from useEffect
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
MAPLIBRE GL JS PATTERNS (PUBLIC LANDING MAP)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Import: import maplibregl from 'maplibre-gl'
Tiles:  https://api.maptiler.com/maps/streets-v2/style.json?key={MAPTILER_KEY}
Always import 'maplibre-gl/dist/maplibre-gl.css' in the map component.

// Map init (MaplibreMap.tsx):
const map = new maplibregl.Map({
  container: containerRef.current,
  style: `https://api.maptiler.com/maps/streets-v2/style.json?key=${process.env.NEXT_PUBLIC_MAPTILER_KEY}`,
  center: [lng, lat],
  zoom: 12
})

// Custom marker (ProjectPin.tsx):
const el = document.createElement('div')
el.className = 'project-pin'   // styled in CSS
new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map)

// Directions / route overlay (LandmarkRoute.tsx):
// Use Maptiler Directions API:
const url = `https://api.maptiler.com/directions/v2/route?origin=${from.lng},${from.lat}&destination=${to.lng},${to.lat}&profile=driving&key=${MAPTILER_KEY}`
// Render result as GeoJSON source + line layer on the map.
// Only one route active at a time — remove previous source before adding new.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
LEAFLET COORDINATE PATTERNS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Always use lib/leaflet-coords.ts. Never convert inline.
// DB format → Leaflet (for rendering)
import { toLeafletCoords, fromLeafletCoords } from '@/lib/leaflet-coords'
// Leaflet CRS.Simple map setup (always this config):
const crs = L.CRS.Simple
const bounds: L.LatLngBoundsExpression = [[0, 0], [height, width]]
// Note: Leaflet bounds are [[minLat, minLng], [maxLat, maxLng]]
// With CRS.Simple: lat=y, lng=x
// So bounds = [[0, 0], [imageHeight, imageWidth]]
const map = L.map(container, {
crs,
minZoom: -2,
maxZoom: 3,
zoomSnap: 0.5
})
L.imageOverlay(imageUrl, bounds).addTo(map)
map.fitBounds(bounds)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
GSAP PATTERNS (PUBLIC SITE ONLY)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Never use GSAP in admin pages.
Always register plugins in the component or a central gsap-config.ts.
// Standard scroll reveal (use on all public content sections):
gsap.from(el, {
opacity: 0,
y: 24,
duration: 0.6,
ease: 'power2.out',
scrollTrigger: { trigger: el, start: 'top 85%' }
})
// Stagger reveal for lists/grids:
gsap.from(items, {
opacity: 0,
y: 24,
duration: 0.6,
stagger: 0.08,
ease: 'power2.out',
scrollTrigger: { trigger: parent, start: 'top 85%' }
})
// Hero text reveal (SplitText, line by line):
// See components/map/HeroSection.tsx for the reference implementation.
// Smooth accordion (pricing breakdown):
gsap.to(panel, {
height: isOpen ? 'auto' : 0,
duration: 0.3,
ease: 'power2.inOut'
})
// Lenis initialisation is in app/(public)/layout.tsx.
// Import useLenis() from @studio-freight/lenis/react where needed.
// GSAP ScrollTrigger is connected to Lenis in layout.tsx.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
OTP FLOW PATTERN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
OTP is handled via Supabase Auth phone sign-in. No Twilio SDK in code.
Twilio must be enabled in: Supabase dashboard → Auth → Providers → Phone.

Client flow (OtpField.tsx):
1. User enters phone → supabase.auth.signInWithOtp({ phone })
2. User enters 6-digit code → supabase.auth.verifyOtp({ phone, token: code, type: 'sms' })
3. On success → session.access_token stored in React state (NOT localStorage)
4. access_token passed as verification_token in lead submission body

Server validation (in /api/leads/* routes):
  const { data: { user } } = await supabase.auth.getUser(verification_token)
  if (!user || user.phone !== phone) → reject

OTP state machine:
IDLE → SENDING → SENT → VERIFYING → VERIFIED → SUBMITTED
         ↓              ↓
       ERROR          ERROR (wrong code / expired)
Handle all states in OtpField. Do not duplicate logic in parent forms.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
POLYGON EDITOR — ADMIN TOOL
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Three mutually exclusive modes: VIEW | DRAW | EDIT
Only one polygon selected at a time in EDIT mode.
Escape key always cancels DRAW mode and discards vertices.
Drawing rules:

Minimum 3 vertices before "Close & Save" activates
Plot identifier: alphanumeric + hyphens only, unique per phase
Validate identifier uniqueness against local state before saving
New polygon saved as status: 'available' by default
After save: return to VIEW mode, new polygon appears on map

Editing rules:

Vertex handles: draggable L.CircleMarker (radius 6)
Polygon reshapes live as vertices are dragged
Delete requires confirmation before removing from DB
Save: PATCH /plots/[id] with new polygon_coordinates

Full flow detail: docs/uiux-flow.md → Section A6
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BULK PRICING PATTERN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Bulk pricing modal (BulkPricingModal.tsx) receives an array of plot IDs.
On confirm, it sends one request to Supabase (via browser client):

UPDATE plots SET cost_per_sqft, total_price WHERE id IN (ids)
DELETE FROM plot_charges WHERE plot_id IN (ids)
INSERT INTO plot_charges (one row per charge per plot)

All three must run as a Supabase RPC (database function) to ensure
atomicity. If any step fails, all changes roll back.
The RPC function name: apply_bulk_pricing(plot_ids, pricing, charges)
This RPC is defined in the schema migration.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STORAGE BUCKETS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Bucket name       Access       Notes
site-plans        public       site_plan_image_url on phases table
plot-gallery      public       image_url on plot_images table
plot-360          public       tour_360_url on plots table
brochures         public       brochure_url on projects and phases
thumbnails        public       thumbnail_url on projects table
plot-docs         private      file_url on plot_documents table — signed URLs
Path convention:
{project-id}/{phase-id}/site-plan.jpg         (site-plans)
{project-id}/{phase-id}/{plot-id}/{filename}   (plot-gallery, plot-360)
{project-id}/{filename}                        (brochures project-level)
{project-id}/{phase-id}/{filename}             (brochures phase-level)
{project-id}/thumbnail.jpg                    (thumbnails)
{project-id}/{phase-id}/{plot-id}/{filename}   (plot-docs)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
AGENT RESPONSIBILITIES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
If you are unsure whether a file is in your scope, check this table.
Do not create files outside your assigned scope without confirmation.
feat/api-routes:
app/api/**  lib/crm.ts
feat/public-site:
app/(public)/layout.tsx  app/(public)/page.tsx
components/map/**  components/forms/EntryPopup.tsx
components/forms/OtpField.tsx  components/forms/PhoneInput.tsx
components/nav/Navbar.tsx  lib/supabase/client.ts  lib/supabase/server.ts
feat/admin-core:
middleware.ts  app/(admin)/admin/login/**
app/(admin)/admin/layout.tsx  app/(admin)/admin/projects/**
components/admin/ProjectForm.tsx  components/admin/PhaseForm.tsx
components/admin/FileUpload.tsx  lib/supabase/middleware.ts
feat/site-plan:
app/(public)/project/[slug]/**  components/site-plan/SitePlanViewer.tsx
components/site-plan/PlotPolygon.tsx  components/site-plan/FilterBar.tsx
components/plot/**  components/forms/SiteVisitForm.tsx
lib/leaflet-coords.ts
feat/polygon-tool:
app/(admin)/admin/projects/[id]/phases/[phase_id]/mapping/**
components/site-plan/admin/PolygonEditor.tsx
feat/plot-manager:
app/(admin)/admin/projects/[id]/phases/[phase_id]/plots/**
app/(admin)/admin/leads/**
components/admin/PlotList.tsx  components/admin/PlotForm.tsx
components/admin/BulkPricingModal.tsx  components/admin/LandmarkManager.tsx
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
MCP CAPABILITIES AVAILABLE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Supabase MCP:

Run SQL migrations and queries directly
Create/manage storage buckets and policies
Apply RLS policies
Read table structure and data for debugging

Vercel MCP:

Set/update environment variables
Trigger deployments and check build logs
Read function logs for debugging API routes

GitHub MCP:

Create/switch branches
Commit and push changes
Create PRs for review
Check repo status

Use MCPs instead of shell commands where possible.
Prefer Supabase MCP over raw psql for schema changes.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
WHAT NOT TO DO
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Do not use any UI component library (no Shadcn, Radix, MUI, etc.)
Do not use Three.js, WebGL, R3F, or Framer Motion
Do not use react-query — use Supabase client + React state
Do not create API routes for admin CRUD — use Supabase browser client
Do not use useEffect for data fetching in Server Components
Do not hardcode any colour values — use Tailwind or CSS variables
Do not commit .env.local or any file containing secrets
Do not use localStorage for anything sensitive (JWT, phone, user data)
Do not write raw SQL in components — use Supabase client methods
Do not skip TypeScript types — use the generated types/database.ts
Do not use default Next.js Image optimisation for Supabase Storage images
without configuring the domain in next.config.ts first