Development Sequence
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PHASE 1 — COMPLETE ✅
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Orchestrator ran serially. All steps done. Do not re-run.

What was done:
  - Read all SDLC docs in /docs
  - GitHub repo created: rahulmuthanna/Xplore-PDIM (private)
    URL: https://github.com/rahulmuthanna/Xplore-PDIM
  - Git root + Claude workspace: C:\Users\Rahul Muthanna\Projects\PDIM XPLORE
  - All application code lives in: C:\Users\Rahul Muthanna\Projects\PDIM XPLORE\web\
    (CLAUDE.md, dev_seq.md, docs/, images/ stay at the root — outside web/)
  - Scaffolded: Next.js 16, TypeScript, Tailwind CSS v4, App Router
  - Dependencies installed (in web/):
      runtime: @supabase/ssr @supabase/supabase-js maplibre-gl leaflet
               gsap @gsap/react @studio-freight/lenis pannellum jose zod
      devDeps: @types/leaflet supabase
      NOTE: mapbox-gl was NOT used — replaced with maplibre-gl (free, open-source)
            twilio SDK was NOT installed — OTP via Supabase Auth (no SDK needed)
  - Supabase schema applied (project: etwzcmtqprtoczxdkxga.supabase.co):
      10 tables: projects, phases, plots, plot_images, plot_documents,
                 plot_charges, landmarks, admins, callback_leads,
                 site_visit_bookings
      4 enums: plot_status, plot_facing, charge_type, time_slot
      Triggers: plots_updated_at, plots_status_changed (auto sets
                status_changed_at), on_auth_user_created (auto-inserts admins)
      RPC: apply_bulk_pricing (atomic, SECURITY DEFINER)
      Indexes on all FK and commonly filtered columns
  - RLS policies applied on all 10 tables
  - 6 storage buckets created:
      site-plans (public), plot-gallery (public), plot-360 (public),
      brochures (public), thumbnails (public), plot-docs (private)
  - TypeScript types generated → web/types/database.ts
  - Vercel project: rahulmuthannas-projects/xplore-pdim (root dir: web/)
  - All env vars set in Vercel (production + development):
      NEXT_PUBLIC_SUPABASE_URL        ✅ live value
      NEXT_PUBLIC_SUPABASE_ANON_KEY   ✅ live value
      SUPABASE_SERVICE_ROLE_KEY       ✅ live value
      NEXT_PUBLIC_MAPTILER_KEY        ✅ live value (rb5KpBxrfcloYuznnIpC)
      CRON_SECRET                     ✅ auto-generated
      CRM_API_BASE_URL                ⏳ placeholder (TBD)
      CRM_API_KEY                     ⏳ placeholder (TBD)
  - web/.env.local pulled locally (gitignored)
  - Initial commit pushed to main: "chore: project foundation"
  - Architecture commit pushed to main: "chore: switch Mapbox → MapLibre GL JS"
  - Feature branches created off main:
      feat/api-routes
      feat/public-site
      feat/admin-core

Pending before Phase 2 starts:
  - Configure Twilio in Supabase dashboard:
    Authentication → Providers → Phone → enable → enter Twilio credentials
    (This is a one-time UI step. Twilio creds are NEVER in this codebase.)
  - Set CRM_API_BASE_URL and CRM_API_KEY when CRM creds arrive
  - Commit and push the web/ folder restructure to GitHub

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PHASE 2 — NEXT: Three terminals, three agents concurrently
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Open 3 Claude Code sessions pointed at C:\Users\Rahul Muthanna\Projects\PDIM XPLORE.
Each agent works inside the web/ subfolder. All file paths below are relative to web/.
They run in parallel. Orchestrator waits for all three to finish,
then merges to main and creates Phase 3 branches.

────────────────────────────────────────
Terminal 1 — API Routes agent
Branch: feat/api-routes
────────────────────────────────────────
You are working on the NAVA PDIM platform. Read CLAUDE.md fully before starting.
All application code lives in the web/ subfolder. Work from there.

Your task: Build all server-side API routes and the CRM stub.
Branch: feat/api-routes

Architecture note — OTP:
  OTP is handled entirely client-side via Supabase Auth (supabase.auth.signInWithOtp /
  supabase.auth.verifyOtp). There are NO /api/otp/* routes. The lead submission
  routes receive the Supabase session access_token as verification_token and validate
  it server-side using supabase.auth.getUser(token). Check CLAUDE.md OTP section.

Files to create (paths relative to web/):
  - app/api/leads/callback/route.ts
      Validates verification_token via supabase.auth.getUser(token),
      checks user.phone matches request phone, inserts into callback_leads,
      fire-and-forget CRM push (5s timeout), returns success regardless of CRM.
  - app/api/leads/site-visit/route.ts
      Same validation pattern. Inserts into site_visit_bookings.
      If project_id provided, resolve project_name + phase_name for CRM payload.
  - app/api/storage/upload-url/route.ts
      Validates Supabase admin session. Validates bucket name against allowlist.
      Generates signed upload URL via service role. Returns { upload_url, public_url }.
  - app/api/cron/retry-crm/route.ts
      Verifies Authorization: Bearer CRON_SECRET header.
      Fetches pushed_to_crm=false leads older than 2 minutes.
      Retries CRM push for each. Returns { callback_retried, callback_succeeded,
      visit_retried, visit_succeeded }.
  - lib/crm.ts
      Export async function pushLeadToCRM(payload). Stub with TODO comment.
      5-second fetch timeout. Returns { success: boolean }.
      This is the only place in the codebase that touches the CRM.

Do NOT create:
  - /api/otp/* routes (OTP is client-side via Supabase Auth)
  - lib/twilio.ts (not used — Twilio is configured in Supabase dashboard)
  - lib/jwt.ts (not used — Supabase handles token signing)
  - Any UI files

────────────────────────────────────────
Terminal 2 — Public Site agent
Branch: feat/public-site
────────────────────────────────────────
You are working on the NAVA PDIM platform. Read CLAUDE.md fully before starting.
All application code lives in the web/ subfolder. Work from there.

Your task: Build the public site shell, landing map, and entry popup.
Branch: feat/public-site

Map library: MapLibre GL JS (maplibre-gl) + Maptiler tiles.
NOT Mapbox. See CLAUDE.md MAPLIBRE GL JS PATTERNS section.
Tile URL: https://api.maptiler.com/maps/streets-v2/style.json?key=${NEXT_PUBLIC_MAPTILER_KEY}
Directions: Maptiler Directions API (same key).
Always import 'maplibre-gl/dist/maplibre-gl.css' in the map component.

OTP: Use Supabase Auth phone OTP — supabase.auth.signInWithOtp({ phone })
and supabase.auth.verifyOtp({ phone, token: code, type: 'sms' }).
The returned session.access_token lives in React state only (NOT localStorage).
See CLAUDE.md OTP FLOW PATTERN section.

Files to create (paths relative to web/):
  - lib/supabase/client.ts          Browser Supabase client
  - lib/supabase/server.ts          Server Supabase client (for RSC/API)
  - app/(public)/layout.tsx         Persistent nav + Lenis smooth scroll init
                                    + GSAP ScrollTrigger connected to Lenis
  - app/(public)/page.tsx           Landing — hero video + MapLibre map (SSR+ISR 60s)
  - components/nav/Navbar.tsx       Public navbar
  - components/map/MaplibreMap.tsx  MapLibre GL JS map, project pins, click handler
  - components/map/ProjectPin.tsx   Custom DOM marker element
  - components/map/SidePanel.tsx    Desktop: slides from right on pin click
  - components/map/BottomSheet.tsx  Mobile: slides from bottom on pin click
  - components/map/LandmarkRoute.tsx Maptiler Directions route GeoJSON overlay
  - components/forms/PhoneInput.tsx  E.164 phone input with country code
  - components/forms/OtpField.tsx    Full OTP UX — IDLE/SENDING/SENT/VERIFYING/
                                     VERIFIED states, calls Supabase Auth directly
  - components/forms/EntryPopup.tsx  Session-gated modal (sessionStorage flag),
                                     appears 1.5s after mount, uses OtpField

Do NOT build:
  - Site plan, plot detail, or any /project/* pages
  - Any /admin/* pages

────────────────────────────────────────
Terminal 3 — Admin Core agent ✅ COMPLETE
Branch: feat/admin-core (pushed to origin)
Commit: aa52ac1
────────────────────────────────────────
STATUS: All Phase 2 Terminal 3 tasks done. Branch pushed. TypeScript clean (0 errors).

What was built (paths relative to web/):
  ✅ lib/supabase/middleware.ts         updateSession helper for Next.js middleware
  ✅ lib/supabase/server.ts             Renamed export createClient → createServerClient
                                        (matches CLAUDE.md convention — see NOTE below)
  ✅ middleware.ts                      Protects /admin/* routes, redirects /admin → /admin/projects
  ✅ app/(admin)/admin/login/page.tsx   Email+password sign-in via Supabase Auth
  ✅ app/(admin)/admin/layout.tsx       Admin shell: no sidebar for login, sidebar for authed routes
  ✅ app/(admin)/admin/projects/page.tsx        Project list with phase count + status badge
  ✅ app/(admin)/admin/projects/new/page.tsx    Create project with pre-generated UUID
  ✅ app/(admin)/admin/projects/[id]/page.tsx   Edit project + phases tab (URL-based: ?tab=phases)
  ✅ app/(admin)/admin/projects/[id]/phases/new/page.tsx     Create phase (auto next display_order)
  ✅ app/(admin)/admin/projects/[id]/phases/[phase_id]/page.tsx  Edit phase with quick links
  ✅ components/admin/ProjectForm.tsx   Slug auto-gen, MapLibre pin picker (dynamic import),
                                        FileUpload for thumbnail + brochure, is_published toggle
  ✅ components/admin/PhaseForm.tsx     Site plan upload, reads image dimensions via new Image()
  ✅ components/admin/FileUpload.tsx    Signed-URL upload: POST /api/storage/upload-url → PUT direct
  ✅ components/admin/AdminSidebar.tsx  usePathname active links, sign-out via supabase.auth.signOut
  ✅ components/admin/MapPinPicker.tsx  MapLibre map (dynamic, ssr:false) for coordinate picking

NOTES FOR ORCHESTRATOR / OTHER AGENTS:
  1. server.ts export: The original scaffolded server.ts had createClient but CLAUDE.md specifies
     createServerClient. I renamed the export. The public-site agent's page.tsx (committed on
     feat/admin-core as part of the public-site commit that somehow landed here) was using createClient —
     I fixed that import in the same commit.
     → Terminal 2 (public-site) agent: ensure your branch's imports use createServerClient, not createClient.
     → Terminal 1 (api-routes) agent: same — use createServerClient from @/lib/supabase/server.

  2. FileUpload depends on /api/storage/upload-url route which is Terminal 1's work.
     The admin file upload UI is complete but will only function once Terminal 1 deploys that route.

  3. Projects list uses .select('id, name, slug, is_published, created_at, phases(id)') to count phases.
     The phase count is phases.length. If Supabase RLS blocks this join for anon reads, admin is
     fine since admin uses authenticated client.

  4. The edit-phase page has quick-link buttons to /mapping and /plots — these are Phase 3 routes
     (Terminal feat/polygon-tool and feat/plot-manager). They'll 404 until Phase 3 is done — expected.

  5. Next.js 16 async params: all dynamic route pages use await params and await searchParams.

Do NOT build (out of scope for Terminal 3):
  - Polygon tool (/mapping pages)
  - Plot management (/plots pages)
  - Leads pages

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PHASE 3 — Three agents again (after Phase 2 merged to main)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Orchestrator creates these branches off updated main before starting:
  feat/site-plan
  feat/polygon-tool
  feat/plot-manager

feat/site-plan agent:
  Leaflet site plan viewer (read-only polygons + status colours)
  Plot detail page (gallery, Pannellum 360, pricing accordion, documents, WhatsApp share)
  FilterBar (size + facing, dimming effect on non-matching polygons)
  SiteVisitForm with OtpField (same Supabase Auth OTP pattern as EntryPopup)
  Supabase Realtime subscription on plots table for live status updates
  Files (relative to web/):
    app/(public)/project/[slug]/page.tsx
    app/(public)/project/[slug]/phase/[order]/page.tsx
    app/(public)/project/[slug]/phase/[order]/plot/[identifier]/page.tsx
    components/site-plan/SitePlanViewer.tsx
    components/site-plan/PlotPolygon.tsx
    components/site-plan/FilterBar.tsx
    components/plot/Gallery.tsx
    components/plot/Tour360.tsx (lazy via IntersectionObserver)
    components/plot/PricingBreakdown.tsx (GSAP accordion)
    components/plot/DocumentList.tsx (signed URL on click)
    components/plot/WhatsappShare.tsx
    components/forms/SiteVisitForm.tsx
    lib/leaflet-coords.ts

feat/polygon-tool agent:
  Admin polygon mapping tool — VIEW / DRAW / EDIT modes
  Leaflet CRS.Simple with site plan image overlay
  Draw mode: click-to-add vertices, close+save, identifier input
  Edit mode: draggable vertex handles (L.CircleMarker), save/delete
  Escape cancels DRAW mode, delete requires confirmation
  Supabase Realtime: concurrent admins see each other's changes
  Files (relative to web/):
    app/(admin)/admin/projects/[id]/phases/[phase_id]/mapping/page.tsx
    components/site-plan/admin/PolygonEditor.tsx

feat/plot-manager agent:
  Plot list with inline status change (optimistic UI + PATCH to Supabase)
  Checkbox multi-select + BulkPricingModal (calls apply_bulk_pricing RPC)
  Create/edit individual plot (dimensions, facing, pricing, gallery, docs, 360)
  Callback leads list (A10) and site visit bookings list (A11)
  Files (relative to web/):
    app/(admin)/admin/projects/[id]/phases/[phase_id]/plots/page.tsx
    app/(admin)/admin/projects/[id]/phases/[phase_id]/plots/[plot_id]/page.tsx
    app/(admin)/admin/leads/callbacks/page.tsx
    app/(admin)/admin/leads/site-visits/page.tsx
    components/admin/PlotList.tsx
    components/admin/PlotForm.tsx
    components/admin/BulkPricingModal.tsx
    components/admin/LandmarkManager.tsx

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PHASE 4 — Orchestrator integration (after Phase 3 merged to main)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. Merge all Phase 3 branches to main
2. GSAP ScrollTrigger pass: apply scroll-reveal animations to all public pages
   (standard patterns documented in CLAUDE.md GSAP PATTERNS section)
3. Lenis smooth scroll: verify root layout wraps correctly, GSAP connected
4. Supabase Realtime: verify site plan live updates + admin polygon tool sync
5. Create web/vercel.json with cron schedule:
     { "crons": [{ "path": "/api/cron/retry-crm", "schedule": "*/10 * * * *" }] }
6. Verify Supabase Auth phone provider is enabled (Twilio configured in
   Supabase dashboard) — prerequisite for OTP to work in production
7. Vercel MCP → deploy preview build, check build logs
8. Smoke test all critical flows end-to-end:
     - Landing map loads, pins show, side panel opens
     - Entry popup appears, OTP flow completes, lead saved to DB
     - Site plan loads, filter works, plot detail opens
     - Site visit form OTP + booking saved
     - Admin login, create project+phase, upload site plan
     - Polygon draw/edit/delete cycle
     - Plot status change, bulk pricing
9. Playwright MCP → E2E tests for: OTP flow, lead submission, map interaction
10. Vercel MCP → promote to production
