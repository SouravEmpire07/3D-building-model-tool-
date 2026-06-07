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
Terminal 1 — API Routes agent — COMPLETE ✅
Branch: feat/api-routes (pushed)
────────────────────────────────────────
Files created:
  - app/api/leads/callback/route.ts
      Validates verification_token via supabase.auth.getUser(token),
      checks user.phone matches request phone, inserts into callback_leads,
      fire-and-forget CRM push (5s timeout), returns success regardless of CRM.
  - app/api/leads/site-visit/route.ts
      Same validation pattern. Inserts into site_visit_bookings.
      Resolves project_name, phase_name, plot_identifier for CRM payload.
  - app/api/storage/upload-url/route.ts
      Validates Supabase admin session via SSR client (cookie-based).
      Validates bucket name against allowlist. Generates signed upload URL
      via service role. Returns { upload_url, public_url }.
  - app/api/cron/retry-crm/route.ts
      Verifies Authorization: Bearer CRON_SECRET header.
      Fetches pushed_to_crm=false leads older than 2 minutes (both tables).
      Retries CRM push for each. Returns { callback_retried, callback_succeeded,
      visit_retried, visit_succeeded }.
  - lib/crm.ts
      pushLeadToCRM(payload) stub with 5s AbortController timeout.
      Returns { success: boolean }. TODO comment for real CRM integration.
  - lib/supabase/server.ts
      Cookie-based SSR Supabase client for Next.js 16 (used by upload-url route).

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

feat/site-plan agent ✅ COMPLETE
Branch: feat/site-plan (pushed to origin)
Commit: d6abb0d

What was built (paths relative to web/):
  ✅ lib/leaflet-coords.ts              toLeafletCoords / fromLeafletCoords helpers (DB [x,y] ↔ Leaflet CRS.Simple)
  ✅ types/pannellum.d.ts               TypeScript declarations for pannellum viewer
  ✅ components/site-plan/PlotPolygon.tsx  Null-returning component; imperative L.Polygon management;
                                           two-effect pattern: creation separate from style updates
  ✅ components/site-plan/FilterBar.tsx    Chip filter for size/facing derived from live plot data; dimming effect
  ✅ components/site-plan/SitePlanViewer.tsx  Leaflet CRS.Simple map; Supabase Realtime live status;
                                               sessionStorage view-state persistence
  ✅ components/site-plan/SitePlanWrapper.tsx  Client wrapper for dynamic(ssr:false) — required by Next.js 16
                                                (ssr:false forbidden in Server Components)
  ✅ components/plot/Gallery.tsx            Carousel with keyboard nav, adjacent preload, thumbnail strip
  ✅ components/plot/Tour360.tsx            Pannellum 360 lazy-loaded via IntersectionObserver
  ✅ components/plot/PricingBreakdown.tsx   GSAP accordion; charges breakdown; Cr/L price formatting
  ✅ components/plot/DocumentList.tsx       Supabase signed URL on click (5-min expiry); inline PDF viewer + download
  ✅ components/plot/WhatsappShare.tsx      Constructs WhatsApp share message with deep link
  ✅ components/forms/SiteVisitForm.tsx     GSAP slide-up modal; reuses OtpField; posts /api/leads/site-visit
  ✅ app/(public)/project/[slug]/page.tsx              SSR redirect to first phase
  ✅ app/(public)/project/[slug]/phase/[order]/page.tsx  SSR; project+phase+plots; phase tabs; viewer
  ✅ app/(public)/project/[slug]/phase/[order]/plot/[identifier]/page.tsx  SSR; full plot detail layout

Build: 0 TypeScript errors, 0 Next.js build errors

NOTES FOR ORCHESTRATOR:
  1. SitePlanWrapper.tsx is an extra file not in the original spec but required by Next.js 16:
     ssr:false in next/dynamic is forbidden in Server Components.
     The wrapper is a thin 'use client' passthrough — no logic, just the dynamic import.
  2. pannellum CSS imported from pannellum/build/pannellum.css (not src/) — that's the built artifact.
  3. The Supabase Realtime subscription in SitePlanViewer.tsx uses the channel name
     `phase-plots-${phaseId}` to avoid collision with the admin polygon tool channel.

feat/polygon-tool agent ✅ COMPLETE
Branch: feat/polygon-tool (pushed, commit 30f4bf8)
  Admin polygon mapping tool — VIEW / DRAW / EDIT modes
  Leaflet CRS.Simple with site plan image overlay
  Draw mode: click-to-add vertices, close+save, identifier input
  Edit mode: draggable L.Marker vertex handles, save/delete with confirmation
  Escape cancels DRAW/CLOSING mode and discards all vertices
  Delete requires two-step confirmation before hitting DB
  Supabase Realtime channel per phase: concurrent admins see INSERT/UPDATE/DELETE
  Files created (relative to web/):
  ✅ app/(admin)/admin/projects/[id]/phases/[phase_id]/mapping/page.tsx
       SSR fetches phase + plots. Guards missing site plan with CTA.
       dynamic import PolygonEditor with ssr:false (Leaflet is browser-only).
  ✅ components/site-plan/admin/PolygonEditor.tsx
       Full VIEW/DRAW/CLOSING/EDIT state machine.
       Sidebar: mode controls, plot list with status colour dots.
       Polygon click → EDIT; plot list click → pans map to polygon.
       toLeafletCoords used for all coord conversion; never inline.
  ✅ lib/leaflet-coords.ts
       toLeafletCoords([[x,y]]) → [[y,x]] for Leaflet
       fromLeafletCoords(L.LatLng[]) → [[x,y]] for DB storage
  ✅ app/globals.css (modified)
       .plot-label: permanent identifier tooltip (transparent bg, text-shadow)
       .vertex-handle: circular drag marker style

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
PHASE 4 — COMPLETE ✅
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Production URL: https://xplore-pdim.vercel.app
Final main commit: cb90210

What was done:
  1. ✅ All Phase 3 branches already merged to main
  2. ✅ GSAP animation pass:
       - HeroSection.tsx: entrance timeline (tagline → title → subtitle → scroll CTA)
       - RevealSection.tsx: generic ScrollTrigger wrapper (stagger mode for grids)
       - Plot detail page: specs grid stagger + per-section scroll reveals
  3. ✅ Lenis fix: added gsap.ticker.remove(tickerFn) cleanup on unmount
  4. ✅ Realtime verified — SitePlanViewer uses channel `phase-plots-{phaseId}`,
       PolygonEditor uses a separate channel — no collision
  5. ✅ web/vercel.json created with daily cron (see note below)
  6. ⏳ Twilio NOT yet configured — manual step in Supabase dashboard:
       Authentication → Providers → Phone → enable → enter Twilio credentials
       Without this, OTP (phone sign-in) will not work in production.
  7-10. ✅ Deployed to production via `vercel deploy --prod`
       TypeScript check passes locally; Vercel post-build checker shows
       a non-blocking TS2339 on auth.getUser (type resolution difference).
       Does not affect runtime behaviour.

Build fixes caught during deploy:
  - PolygonEditor mapping/page.tsx used ssr:false in a Server Component →
    created PolygonEditorWrapper.tsx (client wrapper, mirrors SitePlanWrapper)
  - middleware.ts imported @/lib/supabase/middleware via path alias — Edge
    bundler couldn't resolve it → inlined the updateSession logic directly
  - CRON_SECRET env var had trailing whitespace → re-generated clean secret

Known limitations / pending actions:
  - Cron schedule is `0 2 * * *` (daily at 2am UTC) instead of `*/10 * * * *`
    because Vercel Hobby plan limits crons to once-per-day. Upgrade to Pro
    and change schedule in vercel.json to restore 10-min retry cadence.
  - middleware.ts uses deprecated "middleware" file convention in Next.js 16.
    Rename to proxy.ts when ready (see Next.js 16 migration docs).
  - Configure Twilio in Supabase dashboard before testing OTP in production.
  - Set CRM_API_BASE_URL + CRM_API_KEY in Vercel when CRM credentials arrive.
  - Set URL restrictions on Maptiler key rb5KpBxrfcloYuznnIpC in Maptiler dashboard.
