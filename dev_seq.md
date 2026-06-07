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
Terminal 2 — Public Site agent ✅ COMPLETE
Branch: feat/public-site
────────────────────────────────────────
STATUS: All files committed and pushed to origin/feat/public-site.
Commits: e5f2e35, 83b0542

Files created (paths relative to web/):
  ✅ lib/supabase/client.ts          createBrowserClient() factory
  ✅ lib/supabase/server.ts          createServerClient() factory (export name
                                     matches CLAUDE.md pattern; fixes createClient
                                     that api-routes agent used — see NOTE below)
  ✅ app/(public)/layout.tsx         Lenis init, GSAP ScrollTrigger connected,
                                     wraps Navbar + EntryPopup
  ✅ app/(public)/page.tsx           SSR + ISR 60s, hero video + MaplibreMap
                                     (app/page.tsx deleted — conflicts with route group)
  ✅ components/nav/Navbar.tsx       Transparent-on-scroll navbar, NAVA branding
  ✅ components/map/MaplibreMap.tsx  MapLibre GL JS, project pins, state management
                                     for SidePanel/BottomSheet, map-fit-to-pins
  ✅ components/map/ProjectPin.tsx   DOM element factory with hover animation,
                                     available-count badge, zero-plots dimming
  ✅ components/map/SidePanel.tsx    GSAP slide-in from right, phase tabs, plot stats,
                                     landmark chips, "View site plan" CTA
  ✅ components/map/BottomSheet.tsx  GSAP slide-up from bottom (mobile), same content
  ✅ components/map/LandmarkRoute.tsx Null-render component — manages MapLibre source/
                                     layer for Maptiler Directions driving route
  ✅ components/forms/PhoneInput.tsx  +91 country code prefix, digit-only, E.164 output
  ✅ components/forms/OtpField.tsx    Full state machine: IDLE→SENDING→SENT→VERIFYING→
                                     VERIFIED, Supabase Auth phone OTP, onVerified cb
  ✅ components/forms/EntryPopup.tsx  1.5s session-gated modal, OtpField → callback
                                     form → POST /api/leads/callback, GSAP open/close

Design decisions / things to know:
  - Landing page: hero video section (100vh) → map section (100vh). Lenis scrolls
    between them. Map section does NOT need ssr:false — useEffect guards DOM init.
  - SidePanel/BottomSheet fetch phase+plot stats on pin click (one round-trip).
    Phase tabs switch locally without re-fetching. Landmark chips toggle route.
  - LandmarkRoute is rendered inside MaplibreMap JSX returning null, receives the
    reactive mapInstance state (not mapRef.current) so effects run correctly.
  - OtpField exports onVerified(accessToken, phone) — both values needed by
    EntryPopup to submit the callback lead correctly.
  - PhoneInput: +91 hardcoded (India). Extend to country selector in Phase 4 if needed.

⚠️  NOTE FOR ORCHESTRATOR — import name conflict:
  lib/supabase/server.ts now exports createServerClient() per CLAUDE.md.
  The api-routes agent's route files (feat/api-routes branch) import createClient()
  from the same file. When merging feat/api-routes → main, you MUST update those
  imports to createServerClient(). Files to fix:
    web/app/api/leads/callback/route.ts
    web/app/api/leads/site-visit/route.ts
    web/app/api/storage/upload-url/route.ts
    web/app/api/cron/retry-crm/route.ts
  OR: add `export const createClient = createServerClient` alias to server.ts
  before merging if you want a no-conflict merge.

⚠️  NOTE FOR ORCHESTRATOR — accidental cross-branch commit:
  Due to git branch state not persisting between shell sessions, the public-site
  commit was accidentally made on feat/admin-core first (commit 5d1e22e appears in
  feat/admin-core history). It was then cherry-picked correctly onto feat/public-site.
  When merging, feat/admin-core will include the public-site files; that's fine —
  they merge cleanly. The canonical source of truth is feat/public-site.

⚠️  NOTE FOR SITE PLAN AGENT (Phase 3 — feat/site-plan):
  OtpField in components/forms/OtpField.tsx is ready to reuse for SiteVisitForm.
  Interface: onVerified(accessToken: string, phone: string) => void
  Just wrap it the same way EntryPopup does — POST to /api/leads/site-visit instead.
  PhoneInput is also reusable as-is.

⚠️  PREREQUISITE FOR OTP TO WORK:
  Twilio must be enabled in Supabase dashboard before testing:
  Authentication → Providers → Phone → enable → enter Twilio Account SID + Token
  Without this, supabase.auth.signInWithOtp({ phone }) will return an error.

────────────────────────────────────────
Terminal 3 — Admin Core agent
Branch: feat/admin-core
────────────────────────────────────────
You are working on the NAVA PDIM platform. Read CLAUDE.md fully before starting.
All application code lives in the web/ subfolder. Work from there.

Your task: Build admin auth, layout, and project/phase management.
Branch: feat/admin-core

Admin is a UTILITY tool. No GSAP, no Lenis. Functional only.
All admin data mutations go directly browser → Supabase (RLS + auth session).
No API routes for CRUD.

Files to create (paths relative to web/):
  - lib/supabase/middleware.ts         Supabase Auth session helper for middleware
  - middleware.ts                      Next.js middleware — protects all /admin/* routes,
                                       redirects unauthenticated to /admin/login
  - app/(admin)/admin/login/page.tsx   Email + password sign-in via Supabase Auth
  - app/(admin)/admin/layout.tsx       Admin shell with sidebar nav
  - app/(admin)/admin/projects/page.tsx        Project list (A2)
  - app/(admin)/admin/projects/new/page.tsx    Create project (A3)
  - app/(admin)/admin/projects/[id]/page.tsx   Edit project + phase list tab (A3+A4)
  - app/(admin)/admin/projects/[id]/phases/new/page.tsx     Create phase (A5)
  - app/(admin)/admin/projects/[id]/phases/[phase_id]/page.tsx  Edit phase (A5)
  - components/admin/ProjectForm.tsx   Create/edit project form (slug auto-gen,
                                       map pin picker, thumbnail + brochure upload,
                                       is_published toggle)
  - components/admin/PhaseForm.tsx     Create/edit phase form (site plan upload,
                                       reads image dimensions client-side after upload)
  - components/admin/FileUpload.tsx    Reusable signed-URL upload component
                                       (POST /api/storage/upload-url → PUT to Supabase)

Do NOT build:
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
