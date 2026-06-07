PDIM XPLORE — Testing Guide
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Production URL:  https://xplore-pdim.vercel.app
Admin URL:       https://xplore-pdim.vercel.app/admin
Supabase:        https://etwzcmtqprtoczxdkxga.supabase.co

⚠️  PREREQUISITE: OTP (phone sign-in) will NOT work until Twilio is
configured in the Supabase dashboard. All OTP-dependent flows below
(Entry popup, Site Visit form) are marked [NEEDS TWILIO].
Everything else can be tested immediately.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SECTION 1 — ADMIN PANEL
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Test these first so the public site has content to display.

────────────────────────────────────────
A1. Admin Login
────────────────────────────────────────
URL: /admin/login

Steps:
  1. Visit /admin — should redirect to /admin/login
  2. Enter your admin email + password
  3. Submit

Expected:
  ✓ Redirect to /admin/projects on success
  ✓ Error message shown on wrong credentials
  ✓ Visiting /admin/login while logged in → redirected to /admin/projects

Edge cases:
  - Visiting any /admin/* while logged out → redirected to /admin/login
  - After logout (sidebar button) → session cleared, redirected to /admin/login

────────────────────────────────────────
A2. Create a Project
────────────────────────────────────────
URL: /admin/projects/new

Steps:
  1. Click "New Project" on the projects list
  2. Fill in: Name, Slug (auto-generated from name — verify it), Location,
     Latitude, Longitude (use the map pin picker), Description
  3. Upload a Thumbnail image
  4. Upload a Brochure PDF
  5. Toggle "Published" OFF for now
  6. Save

Expected:
  ✓ Slug auto-generates from name (lowercase, hyphens)
  ✓ Map pin picker opens MapLibre map, click sets lat/lng fields
  ✓ Thumbnail upload: click → select image → "Uploading…" → shows filename
  ✓ Brochure upload: same flow with a PDF
  ✓ On save: redirected to /admin/projects/[id]
  ✓ Project appears in the projects list

────────────────────────────────────────
A3. Create a Phase
────────────────────────────────────────
URL: /admin/projects/[id]/phases/new

Steps:
  1. Open the project → Phases tab → "Add Phase"
  2. Fill: Name (e.g. "Phase 1"), Description
  3. Upload Site Plan image (a PNG/JPG of a floor plan)
  4. Upload Phase Brochure (optional)
  5. Save

Expected:
  ✓ Site plan upload: image → API generates signed URL → PUT to Supabase Storage
  ✓ Image dimensions auto-read (width × height stored)
  ✓ Phase appears in the phases tab with display_order = 1
  ✓ Quick links to Mapping and Plots appear on the phase detail page

────────────────────────────────────────
A4. Polygon Mapping Tool
────────────────────────────────────────
URL: /admin/projects/[id]/phases/[phase_id]/mapping

Steps:
  1. Open the mapping page — should see the site plan image in a Leaflet map
  2. DRAW a polygon:
     a. Click "Draw" button in sidebar
     b. Click 3+ points on the image to place vertices
     c. "Close & Save" button activates after 3 vertices
     d. Enter a plot identifier (alphanumeric + hyphens only, e.g. "A-01")
     e. Click "Close & Save"
  3. Verify polygon appears on map, coloured green (available)
  4. EDIT a polygon:
     a. Click the polygon → switches to EDIT mode
     b. Drag vertex handles to reshape
     c. Click "Save" in sidebar
  5. DELETE a polygon:
     a. Select polygon → EDIT mode
     b. Click "Delete" → confirmation step
     c. Confirm delete
  6. Press Escape while drawing → vertices discarded, returns to VIEW

Expected:
  ✓ Leaflet CRS.Simple map loads the site plan image full-screen
  ✓ DRAW: minimum 3 vertices before "Close & Save" is enabled
  ✓ Duplicate identifier → error shown, save blocked
  ✓ Vertex handles are blue circles (L.CircleMarker radius 6)
  ✓ Dragging vertex updates polygon shape live
  ✓ DELETE: two-step confirmation (no accidental deletes)
  ✓ After save: returns to VIEW mode, polygon visible with identifier label
  ✓ Plot list in sidebar shows all plots with colour-coded status dots

────────────────────────────────────────
A5. Plot Management
────────────────────────────────────────
URL: /admin/projects/[id]/phases/[phase_id]/plots

Steps:
  1. View the plot list — plots drawn in mapping tool appear here
  2. Change a plot status (click the status dropdown inline → available/booked/blocked)
  3. Verify optimistic UI update + DB persist (refresh page, check status held)
  4. Select 2+ plots with checkboxes → "Bulk Pricing" button appears
  5. Bulk pricing modal: enter cost per sqft and charges → Confirm
  6. Open an individual plot → fill: Width, Depth, Area, Facing, Survey No.
  7. Upload plot images (Gallery)
  8. Upload a document (plot-docs bucket — private)
  9. Add a 360 tour URL

Expected:
  ✓ Status change: colour dot updates immediately (optimistic), DB updated
  ✓ Status colours: green = available, red = booked, grey = blocked
  ✓ Bulk pricing: apply_bulk_pricing RPC runs atomically
  ✓ Gallery upload: images appear in order, can reorder by drag
  ✓ Document upload: no public URL shown (private bucket), storage path saved
  ✓ Plot form saves each section independently (no full-page reload)

────────────────────────────────────────
A6. Landmark Manager
────────────────────────────────────────
URL: /admin/projects/[id] (Projects tab or dedicated section)

Steps:
  1. Add a landmark: Name, Latitude, Longitude
  2. Save

Expected:
  ✓ Landmark appears in the list
  ✓ Will show as a chip in the public site SidePanel/BottomSheet

────────────────────────────────────────
A7. Publish the Project
────────────────────────────────────────
Steps:
  1. Open the project edit page
  2. Toggle "Published" ON
  3. Save

Expected:
  ✓ Project now shows on the public landing page map

────────────────────────────────────────
A8. Leads — Callback Requests
────────────────────────────────────────
URL: /admin/leads/callbacks

Steps:
  1. Visit the page after submitting a test callback from the public site
  2. Verify lead appears with correct name, phone, timestamp
  3. Test filter buttons (All / Pending CRM)

Expected:
  ✓ Page is server-rendered (no loading spinner on first paint)
  ✓ pushed_to_crm = false leads show in "Pending CRM" filter
  ✓ Filter updates the table without a page reload

────────────────────────────────────────
A9. Leads — Site Visit Bookings
────────────────────────────────────────
URL: /admin/leads/site-visits

Steps:
  1. Same as above — verify after submitting a test site visit booking
  2. Check date, time slot, project/phase/plot fields

Expected:
  ✓ All fields display correctly
  ✓ Filter by "Pending CRM" works


━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SECTION 2 — PUBLIC SITE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

────────────────────────────────────────
P1. Landing Page — Hero + Animations
────────────────────────────────────────
URL: /

Steps:
  1. Load the page fresh (hard refresh)
  2. Watch the hero section

Expected:
  ✓ Video plays fullscreen with dark overlay
  ✓ "Xsquared Developments" fades in from top
  ✓ "NAVA" slides up into view
  ✓ Subtitle fades in
  ✓ "Explore projects" scroll CTA fades in last
  ✓ Navbar is transparent over video, turns white/frosted on scroll
  ✓ Clicking "Explore projects" or scrolling → map section appears (smooth Lenis scroll)

────────────────────────────────────────
P2. Landing Page — MapLibre Map
────────────────────────────────────────
URL: /

Steps:
  1. Scroll to map section (or wait for auto-scroll)
  2. Verify your published project pin appears on the map
  3. Click the project pin
  4. Desktop: side panel slides in from right
  5. Mobile (< 768px): bottom sheet slides up
  6. Switch between phase tabs in the panel
  7. Click a landmark chip → route drawn on map
  8. Click another landmark chip → previous route removed, new route drawn
  9. Click same landmark chip → route removed (toggle off)
  10. Click "View site plan" CTA

Expected:
  ✓ Maptiler tiles load (streets-v2 style)
  ✓ Pin shows project name + green available-count badge
  ✓ Pin with 0 available plots: grey/dimmed appearance
  ✓ Side panel: phase tabs, available count, starting price, landmark chips
  ✓ Route overlay: blue driving route line to/from landmark
  ✓ Close button (×) dismisses panel + removes route
  ✓ "View site plan" → navigates to /project/[slug]

────────────────────────────────────────
P3. Entry Popup [NEEDS TWILIO]
────────────────────────────────────────
URL: / (appears 1.5s after page load, once per session)

Steps:
  1. Clear sessionStorage (DevTools → Application → Storage → Clear)
  2. Reload page, wait 1.5s
  3. OTP step: enter phone number → "Send OTP" → enter 6-digit code
  4. Details step: enter name (+ optional job title)
  5. Submit

Expected:
  ✓ Popup fades in with scale-up animation
  ✓ Phone field: +91 prefix hardcoded, digits only
  ✓ After OTP verified: phone shown as "verified" in green
  ✓ Submit: lead saved to callback_leads table in Supabase
  ✓ Success state shows "We'll call you shortly!"
  ✓ Popup auto-closes after 2s
  ✓ sessionStorage key set → popup doesn't reappear on reload
  ✓ Clicking outside popup → dismisses it

Error cases:
  ✓ Wrong OTP code → error message shown
  ✓ Expired OTP (> 60s) → error message shown

────────────────────────────────────────
P4. Site Plan Viewer
────────────────────────────────────────
URL: /project/[slug]/phase/1

Steps:
  1. Verify site plan image loads in the Leaflet CRS.Simple map
  2. Zoom in/out with scroll wheel and pinch
  3. Pan the map by dragging
  4. Check status legend (bottom right): Available/Booked/Blocked
  5. Click an available (green) polygon → navigates to plot detail
  6. Use FilterBar: filter by dimension size
  7. Use FilterBar: filter by facing direction
  8. Clear filters
  9. Switch between Phase tabs (if multiple phases)

Expected:
  ✓ Polygons render in correct status colours (green/red/grey)
  ✓ Hover over polygon → tooltip shows plot identifier
  ✓ Filter: non-matching polygons dim (low opacity), matching stay full
  ✓ View state persists on back-navigate (sessionStorage)
  ✓ "Book Visit" button in header opens SiteVisitForm

Realtime test (open two browser tabs):
  1. Tab 1: Admin → change a plot status
  2. Tab 2: Public site plan page for the same phase
  Expected: plot colour updates in Tab 2 within ~1s (no refresh)

────────────────────────────────────────
P5. Plot Detail Page — Animations
────────────────────────────────────────
URL: /project/[slug]/phase/1/plot/[identifier]

Steps:
  1. Load the page
  2. Check the spec cards (Dimensions, Area, Facing, Survey No.)
  3. Scroll down slowly through the page

Expected:
  ✓ Spec cards stagger-reveal (each card fades in 80ms after the previous)
  ✓ Gallery section fades in from below when scrolled into view
  ✓ 360 Tour section fades in from below
  ✓ Pricing section fades in from below
  ✓ Boundaries section fades in from below
  ✓ Documents section fades in from below
  ✓ CTA row fades in from below

────────────────────────────────────────
P6. Plot Detail Page — Content
────────────────────────────────────────
URL: /project/[slug]/phase/1/plot/[identifier]

Steps:
  1. Verify all spec fields show correct values
  2. Gallery: click images to advance, check keyboard arrow navigation,
     check thumbnail strip
  3. 360 Tour: scroll into view → Pannellum viewer lazy-loads, can look around
  4. Pricing accordion:
     a. Click "View additional charges" → panel expands (GSAP animation)
     b. Charges listed with correct amounts
     c. Grand total = base + all charges
     d. Click again → collapses
  5. Documents: click a document → signed URL fetched → opens PDF in new tab
  6. "Book a Site Visit" → opens SiteVisitForm modal [NEEDS TWILIO for full flow]
  7. WhatsApp Share button → opens wa.me link with pre-filled message

Expected:
  ✓ Gallery: keyboard navigation works, thumbnail strip highlights current
  ✓ Pricing: percentage charges compute correctly (value% × base price)
  ✓ Pricing: flat charges add fixed amount
  ✓ Documents: signed URL generated on click (not on page load), expires in 5 min
  ✓ WhatsApp link contains plot identifier, area, price, and deep link URL

────────────────────────────────────────
P7. Site Visit Form [NEEDS TWILIO]
────────────────────────────────────────
Trigger: "Book Visit" button on site plan header or "Book a Site Visit" on plot detail

Steps:
  1. Click trigger → modal slides up (GSAP from bottom)
  2. Step 1: verify phone via OTP
  3. Step 2: enter name, preferred date (today or later), time slot
  4. Submit

Expected:
  ✓ Minimum date = today (past dates blocked)
  ✓ Time slot buttons: Morning / Afternoon / Evening (mutually exclusive)
  ✓ On success: "Visit Booked!" confirmation
  ✓ Lead appears in /admin/leads/site-visits
  ✓ project_id, phase_id, plot_id populated correctly (when opened from plot page)
  ✓ Escape key → modal closes
  ✓ Click backdrop → modal closes


━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SECTION 3 — API ROUTES (manual cURL tests)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Base URL: https://xplore-pdim.vercel.app

────────────────────────────────────────
API1. Callback Lead (unauthenticated, requires valid OTP token)
────────────────────────────────────────
POST /api/leads/callback
Body: { "name": "Test", "phone": "+91XXXXXXXXXX",
        "verification_token": "<from OTP flow>", "job_title": "Engineer" }

Expected 200: { "success": true, "id": "uuid" }
Expected 401: missing/wrong token → { "success": false, "error": "invalid_token" }
Expected 401: phone mismatch → { "success": false, "error": "phone_mismatch" }
Expected 400: missing fields → { "success": false, "error": "invalid_request" }

────────────────────────────────────────
API2. Site Visit (unauthenticated, requires valid OTP token)
────────────────────────────────────────
POST /api/leads/site-visit
Body: { "name": "Test", "phone": "+91XXXXXXXXXX",
        "verification_token": "<token>",
        "preferred_date": "2026-07-01", "preferred_time_slot": "morning" }

Expected 200: { "success": true, "id": "uuid" }

────────────────────────────────────────
API3. Upload URL (requires admin session cookie)
────────────────────────────────────────
Must be called from a logged-in browser session (has sb-*-auth-token cookie).

POST /api/storage/upload-url
Body: { "bucket": "thumbnails", "path": "test/thumb.jpg", "content_type": "image/jpeg" }

Expected 200: { "upload_url": "https://...", "public_url": "https://..." }
Expected 401: no session → { "error": "unauthorized" }

For plot-docs bucket:
Body: { "bucket": "plot-docs", "path": "test/doc.pdf", "content_type": "application/pdf" }
Expected 200: { "upload_url": "https://..." }  ← no public_url (private bucket)

────────────────────────────────────────
API4. CRM Retry Cron
────────────────────────────────────────
POST /api/cron/retry-crm
Header: Authorization: Bearer 25f4a474db0a2d46c022edf111c4a8d3a1bf59a31a6b932417615e164faf0418

Expected 200: { "callback_retried": N, "callback_succeeded": N,
                "visit_retried": N, "visit_succeeded": N }
Expected 401: wrong/missing secret → { "error": "unauthorized" }


━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SECTION 4 — DATABASE CHECKS (Supabase dashboard)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
After running the flows above, verify in the Supabase Table Editor:

  callback_leads table:
    ✓ Row inserted with correct name, phone, created_at
    ✓ pushed_to_crm = false (CRM stub returns false in dev)
    ✓ project_id, phase_id, plot_id populated when provided

  site_visit_bookings table:
    ✓ Row inserted with preferred_date and preferred_time_slot
    ✓ Same FK fields as above

  plots table:
    ✓ Status change from admin → status_changed_at auto-updated by trigger
    ✓ polygon_coordinates stored as [[x,y], ...] (NOT [[lat,lng]])

  plot_charges table:
    ✓ After bulk pricing: old charges deleted, new ones inserted
    ✓ charge_type = 'percentage' or 'flat' only


━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SECTION 5 — STORAGE CHECKS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
In Supabase Storage dashboard, after uploads:

  thumbnails (public):    project-id/thumbnail.jpg — publicly accessible URL
  site-plans (public):    project-id/phase-id/site-plan.jpg
  plot-gallery (public):  project-id/phase-id/plot-id/filename.jpg
  brochures (public):     project-id/filename.pdf
  plot-360 (public):      project-id/phase-id/plot-id/tour.jpg
  plot-docs (PRIVATE):    project-id/phase-id/plot-id/filename.pdf
                          → direct URL returns 403 (requires signed URL)
                          → clicking in UI generates signed URL (5 min expiry)


━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SECTION 6 — RESPONSIVE / DEVICE CHECKS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Test these at: 375px (iPhone SE), 768px (iPad), 1280px (desktop)

  Landing page:
    ✓ Hero text is readable at all sizes
    ✓ Map fills full viewport height

  Map panel:
    ✓ Desktop (≥768px): SidePanel slides in from right
    ✓ Mobile (<768px): BottomSheet slides up from bottom
    ✓ BottomSheet scrollable when content overflows

  Site plan:
    ✓ Filter bar scrolls horizontally on mobile
    ✓ "Book Visit" button visible in header

  Plot detail:
    ✓ Spec cards: 2-col on mobile, 4-col on desktop
    ✓ CTA row: stacked on mobile, side-by-side on desktop


━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SECTION 7 — KNOWN LIMITATIONS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. OTP FLOWS BLOCKED until Twilio configured in Supabase dashboard
   → Entry popup, Site Visit form, Callback form all show "send OTP" but
     signInWithOtp() will return an error until the provider is enabled

2. CRM push always fails (stub) — pushLeadToCRM() returns { success: false }
   → Leads are saved to DB correctly, pushed_to_crm stays false
   → Will be fixed when CRM_API_BASE_URL + CRM_API_KEY are provided

3. Cron job runs daily at 2am UTC (not every 10 min)
   → Vercel Hobby plan limitation. Upgrade to Pro to restore */10 schedule

4. No hero video file at /public/hero.mp4
   → The hero video section shows a black background if hero.mp4 is missing
   → Place your video at web/public/hero.mp4 (or update the src in page.tsx)

5. middleware.ts deprecation warning
   → Next.js 16 prefers proxy.ts over middleware.ts (non-breaking for now)
