Screen Inventory 
Public Site — 5 Screens
#
Screen number
name
Type

P1
Landing Map
Full page
P2
Side Panel / Bottom Sheet
Overlay on P1
P3
Site Plan View
Full page
P4
Plot Detail
Pop up
P5
Callback Popup
Modal, session-gated
P6
Site Visit Booking
Modal, accessible from P3 and P4

Admin Dashboard — 11 Screens
#
Screen number
name
Type

A1
Login
Full page
A2
Projects List
Full page
A3
Create / Edit Project
Full page
A4
Phase List
Tab within A3
A5
Create / Edit Phase
Full page
A6
Polygon Mapping Tool
Full page
A7
Plots List
Full page
A8
Create / Edit Plot
Full page / drawer
A9
Bulk Pricing Panel
Modal within A7
A10
Callback Leads
Full page
A11
Site Visit Bookings
Full page


URL Structure
Public

/                                               Landing map
/project/[slug]                                 Site plan — defaults to phase 1
/project/[slug]/phase/[order]                   Site plan — specific phase
/project/[slug]/phase/[order]/plot/[identifier] Plot detail

Admin (all behind Supabase Auth middleware)

/admin                                          			Redirects → /admin/projects
/admin/projects                                 			   A2
/admin/projects/new                      			   A3 create mode
/admin/projects/[id]                            			   A3 edit mode + A4 phase list
/admin/projects/[id]/phases/new                 		   A5 create mode
/admin/projects/[id]/phases/[phase_id]          		   A5 edit mode
/admin/projects/[id]/phases/[phase_id]/mapping  	   A6 polygon tool
/admin/projects/[id]/phases/[phase_id]/plots    	   A7
/admin/projects/[id]/phases/[phase_id]/plots/[plot_id]  A8
/admin/leads/callbacks                          		  A10
/admin/leads/site-visits                        		  A11

Public Site — Technical Flow
P1 — Landing Map
Data fetched on load (SSR):
SELECT p.id, p.name, p.slug, p.latitude, p.longitude,
       p.thumbnail_url, p.is_published,
       COUNT(pl.id) FILTER (WHERE pl.status = 'available') AS available_count,
       MIN(pl.total_price) AS starting_price
FROM projects p
LEFT JOIN phases ph ON ph.project_id = p.id
LEFT JOIN plots pl ON pl.phase_id = ph.id
WHERE p.is_published = true
GROUP BY p.id
This single query gives the map everything it needs. No waterfall.
Thumbnail fallback logic — handled in the query layer:
sql
COALESCE(p.thumbnail_url, (
  SELECT pi.image_url FROM plot_images pi
  JOIN plots pl ON pl.id = pi.plot_id
  JOIN phases ph ON ph.id = pl.phase_id
  WHERE ph.project_id = p.id
  ORDER BY pi.display_order ASC
  LIMIT 1
)) AS resolved_thumbnail
Pin states:
Default — company logo marker, available count badge
Zero available — badge turns gray, pin opacity reduced
Hover (desktop only) — tooltip card appears with thumbnail + project name. Card dismisses on mouse leave
Active (clicked) — pin highlighted, side panel/bottom sheet opens
Side panel / bottom sheet states:
Loading — skeleton while phase data fetches client-side on first open
Loaded — shows name, phase tabs, available count, starting price, landmark chips
Phase tab switch — re-fetches landmark and plot count data for selected phase
Landmark chip clicked — Mapbox Directions API call fires, route layer renders on map, distance shown. Clicking again removes the route. Only one route shown at a time
Entry popup (P5) trigger logic:
javascript
// Runs once on mount of root layout component
if (!sessionStorage.getItem('popup_shown')) {
  setTimeout(() => setPopupVisible(true), 1500)
}
// On popup close or submit:
sessionStorage.setItem('popup_shown', 'true')
setPopupVisible(false)
The 1.5s delay lets the map load first so the popup doesn't block a blank screen.

P3 — Site Plan View
Data fetched on load (SSR):
SELECT ph.site_plan_image_url, ph.site_plan_width, ph.site_plan_height,
       pl.id, pl.plot_identifier, pl.status, pl.polygon_coordinates,
       pl.width_ft, pl.depth_ft, pl.area_sqft, pl.facing,
       pl.cost_per_sqft, pl.total_price
FROM phases ph
JOIN plots pl ON pl.phase_id = ph.id
WHERE ph.project_id = [project_id]
AND ph.display_order = [order]
Leaflet setup (client-side after hydration):
javascript
const crs = L.CRS.Simple
const bounds = [[0, 0], [site_plan_height, site_plan_width]]
// Note: Leaflet CRS.Simple uses [y, x] — so height maps to lat, width to lng
const map = L.map(container, { crs, minZoom: -2, maxZoom: 2 })
L.imageOverlay(site_plan_image_url, bounds).addTo(map)
map.fitBounds(bounds)
Polygon rendering: Each plot in the data array becomes an L.Polygon instance. Coordinates stored as [[x, y], ...] are converted to [[y, x], ...] for Leaflet. Color is determined at render time by status:
javascript
const statusColor = { available: '#22c55e', booked: '#ef4444', blocked: '#9ca3af' }
Filter state:
javascript
const [filters, setFilters] = useState({ sizes: [], facings: [] })
Filter options are derived from the actual plot data — distinct combinations of width_ft × depth_ft and distinct facing values present in this phase. No hardcoded options.
Filter effect on polygons:
javascript
plots.forEach(plot => {
  const sizeMatch = filters.sizes.length === 0 ||
    filters.sizes.includes(`${plot.width_ft}x${plot.depth_ft}`)
  const facingMatch = filters.facings.length === 0 ||
    filters.facings.includes(plot.facing)
  const visible = sizeMatch && facingMatch
  polygon.setStyle({ opacity: visible ? 1 : 0.15, fillOpacity: visible ? 0.35 : 0.05 })
})
Status color is preserved on dimmed plots — you can still see a dimmed gray (blocked) or dimmed red (booked) under the filter.
Plot click — navigates to /project/[slug]/phase/[order]/plot/[identifier]. No modal — full page navigation. Browser back returns to site plan with scroll/zoom position preserved via sessionStorage.

P4 — Plot Detail
Data fetched on load (SSR):
Plot core fields
plot_images ordered by display_order
plot_documents (display_name + file_url only — not the file itself)
plot_charges ordered by display_order
Parent phase and project for breadcrumb and back navigation
Section states:
Gallery — array of image URLs, active index tracked in React state. Preloads adjacent images.
360 tour — Pannellum initialises only when user scrolls to that section (IntersectionObserver). Prevents unnecessary load on users who don't scroll that far.
Pricing — cost_per_sqft and total_price shown by default. Charges section collapsed. Click expands with a computed breakdown. No fetch needed — all data is already in the page.
Documents — each document row shows display_name. Click opens PDF in an inline viewer (iframe or PDF.js). Download button available. The actual file URL is resolved client-side from Supabase Storage signed URL, generated on demand when user clicks — not pre-fetched on page load. This prevents unnecessary storage egress.
javascript
const handleDocumentClick = async (fileUrl) => {
  const { data } = await supabase.storage
    .from('plot-docs')
    .createSignedUrl(fileUrl, 300) // 5 min expiry
  setPdfUrl(data.signedUrl)
  setPdfViewerOpen(true)
}
WhatsApp share — constructs URL on click:
javascript
const shareUrl = `${window.location.origin}/project/${slug}/phase/${order}/plot/${identifier}`
const message = `${plot.plot_identifier} | ${plot.width_ft}×${plot.depth_ft} (${plot.area_sqft} sqft) | ${plot.facing} Facing\nPrice: ₹${formatCurrency(plot.total_price)}\n${shareUrl}`
window.open(`https://wa.me/?text=${encodeURIComponent(message)}`)

OTP Verification Flow (P5 + P6)
This is used on both the callback popup and the site visit form. The flow is identical for both — extracted as a reusable component.
State machine:
IDLE → SENDING → SENT → VERIFYING → VERIFIED → SUBMITTED
              ↓              ↓
            ERROR          ERROR (wrong code, expired)
Technical sequence:
1. User enters phone
2. Client → Edge Function: POST /send-otp { phone }
3. Edge Function → Twilio Verify: create verification (channel: sms)
4. Twilio sends SMS
5. Edge Function → Client: { success: true }
   State: IDLE → SENT
   
6. User enters 6-digit code
7. Client → Edge Function: POST /verify-otp { phone, code }
8. Edge Function → Twilio Verify: check verification
9. If approved:
   Edge Function generates short-lived signed JWT { phone, exp: now+10min }
   signed with SUPABASE_JWT_SECRET
   Returns { verified: true, token: <jwt> }
   State: SENT → VERIFIED
   Token stored in React state only (not localStorage)
   
10. User completes form and submits
11. Client → Edge Function: POST /submit-lead { formData, verificationToken }
12. Edge Function validates JWT: checks signature, expiry, phone matches form phone
13. If valid: saves to DB, attempts CRM push
14. Returns success
    State: VERIFIED → SUBMITTED
If Twilio call fails at step 3 — ERROR state, show retry option, no cooldown penalty. If wrong code at step 8 — Twilio allows 5 attempts before the verification expires. Show attempt count to user after 3rd wrong attempt. If JWT expired at step 12 (user took too long) — Edge Function returns { error: 'verification_expired' }, client resets to IDLE and prompts re-verification.

CRM Push Strategy
Lead arrives → save to DB immediately (this never fails the user)
             → attempt CRM push in the same Edge Function call
             → if success: pushed_to_crm = true, pushed_at = now()
             → if failure: pushed_to_crm = false (lead is safe in DB)

Retry mechanism:
Supabase pg_cron job runs every 10 minutes:
  SELECT * FROM callback_leads
  WHERE pushed_to_crm = false AND created_at < now() - interval '2 minutes'
  (same for site_visit_bookings)
  → for each: retry CRM push → update flag on success
The 2-minute buffer prevents a race condition where the cron job retries before the original Edge Function push has finished. Admins can also see pushed_to_crm = false rows in A10/A11 and manually trigger a retry.

Admin Dashboard — Technical Flow
A1 — Login
Supabase Auth email + password. On success, Supabase sets an httpOnly cookie. Next.js middleware on every /admin/* request checks supabase.auth.getSession(). If no session — redirect to /admin/login. No client-side auth logic needed on admin pages — the middleware is the sole gatekeeper.

A3 — Create / Edit Project
Sections:
Basic info: name, slug (auto-generated from name, editable), address
Map pin: embedded Mapbox picker — admin clicks map to set latitude and longitude. Coordinates shown as editable inputs too
Thumbnail: upload or leave blank (fallback to gallery auto-resolved at query time)
Brochure: PDF upload
is_published toggle — project only appears on public map when true
Slug generation:
javascript
const generateSlug = (name) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
Admin can override. Validated unique against existing projects on blur.

A5 — Create / Edit Phase
Sections:
Phase name and display order
Site plan upload
On image upload:
javascript
// Client-side after upload completes
const img = new Image()
img.onload = () => {
  updatePhase({ site_plan_width: img.naturalWidth, site_plan_height: img.naturalHeight })
}
img.src = uploadedUrl
Width and height are extracted client-side immediately after upload and saved to DB. This is simpler and cheaper than doing it server-side.
State after upload:
If phase has no polygons yet → show "Go to Mapping Tool" CTA
If polygons exist → show "Edit Mapping" and "Manage Plots" CTAs

A6 — Polygon Mapping Tool
This is the most technically complex admin screen. Every state matters.
Initial load:
Fetch phase: site_plan_image_url, site_plan_width, site_plan_height
Fetch existing plots: id, plot_identifier, polygon_coordinates, status
Render Leaflet with image + all existing polygons as L.Polygon layers
Each existing polygon gets a popup label showing its plot_identifier
Tool modes (mutually exclusive):
VIEW_MODE      — default, can click polygon to select it
DRAW_MODE      — clicking canvas adds vertices
EDIT_MODE      — selected polygon vertices shown as draggable handles
DRAW_MODE sequence:
1. Admin clicks "New Plot" button → mode = DRAW_MODE
2. Cursor changes to crosshair (CSS)
3. Each map click adds a vertex, temporary lines drawn between vertices
4. Vertices rendered as small draggable circles even while drawing
5. When ≥ 3 vertices exist, "Close & Save" button activates
6. Admin clicks "Close" → polygon closes (line drawn from last point to first)
7. Sidebar input appears: "Plot Identifier" text field
8. Admin types identifier → validated: alphanumeric + hyphens, unique within phase (checked against local state)
9. Admin clicks "Save Plot"
10. POST to /plots: { phase_id, plot_identifier, polygon_coordinates, status: 'available' }
11. On success: new L.Polygon added to map, mode → VIEW_MODE
12. Plot appears in plots list in sidebar
Escape/cancel: Press Escape key at any point during DRAW_MODE → discard vertices → VIEW_MODE.
EDIT_MODE sequence:
1. Admin clicks existing polygon → mode = EDIT_MODE, polygon selected
2. Sidebar shows: identifier (editable), delete button, "Save Changes"
3. Each vertex becomes a draggable L.CircleMarker
4. Admin drags vertices to reshape polygon
5. Admin can also click on a polygon edge to insert a new vertex (L.Polygon supports this via edit plugin)
6. "Save Changes" → PATCH /plots/[id]: { polygon_coordinates: updatedCoords }
7. "Delete Plot" → confirm dialog → DELETE /plots/[id] → polygon removed from map
Coordinate storage format: Leaflet internally uses LatLng objects where lat = y pixel and lng = x pixel (for CRS.Simple). Before saving to DB, convert to standard [x, y]:
javascript
const toStorageFormat = (leafletLatLngs) =>
  leafletLatLngs.map(ll => [Math.round(ll.lng), Math.round(ll.lat)])

const toLeafletFormat = (stored) =>
  stored.map(([x, y]) => L.latLng(y, x))
This conversion is the only place this transformation happens — centralised, not scattered.

A7 — Plots List
Data shown per row: Plot identifier, dimensions, facing, status (color chip), total price, action buttons.
Status change (inline): Admin clicks status chip → dropdown with three options → select → immediate optimistic UI update → PATCH to DB → on error: revert + toast.
Postgres trigger fires automatically on status change in DB:
sql
CREATE OR REPLACE FUNCTION update_status_changed_at()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    NEW.status_changed_at = NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER plots_status_changed
  BEFORE UPDATE ON plots
  FOR EACH ROW
  EXECUTE FUNCTION update_status_changed_at();
SECURITY DEFINER means the trigger runs with owner privileges — it fires regardless of which role (admin or service role) updates the row.

A9 — Bulk Pricing Panel
Trigger: "Apply Bulk Pricing" button on A7 plots list.
Flow:
1. Admin selects plots via checkboxes in A7 (or clicks "Select All in Phase")
2. Opens modal with pricing form:
   - cost_per_sqft (number input)
   - total_price (number input)
   - Charges section: list of { label, charge_type, value } rows
   - "Add charge" button adds a new row
3. Preview shows: "This will overwrite pricing for X selected plots"
4. Admin confirms
5. Client sends: { plot_ids: [...], pricing: { cost_per_sqft, total_price, charges: [...] } }
6. Edge Function (or DB transaction via Supabase RPC):
   a. UPDATE plots SET cost_per_sqft, total_price WHERE id = ANY(plot_ids)
   b. DELETE FROM plot_charges WHERE plot_id = ANY(plot_ids)
   c. INSERT INTO plot_charges (bulk insert of charge rows for each plot_id)
   All three run in a single DB transaction — all succeed or all roll back
The transaction is critical here. A partial update (prices changed but old charges not deleted) would show corrupted pricing to customers.

Plot Status State Machine
        ┌─────────────────────────────┐
         ↓                             │
     AVAILABLE  ←──────────────── BOOKED
         │                             ↑
         │                             │
         └──────► BLOCKED ─────────────┘
All six transitions (available→booked, available→blocked, booked→available, booked→blocked, blocked→available, blocked→booked) are admin-controlled. No automatic transitions. The trigger only records the timestamp of the change — it never changes the status itself.

Data Rendering Strategy (Next.js)
Screen
Strategy
Why
Landing map
SSR + ISR (60s revalidate)
Map data rarely changes, SEO matters, fast initial paint
Site plan view
SSR
Plot status needs to be fresh on load
Plot detail
SSR
Pricing and availability must be accurate
All admin pages
CSR only
Behind auth, no SEO needed, frequent mutations

Admin pages use Supabase client directly in the browser. Public pages use Supabase server client inside Next.js Server Components or getServerSideProps equivalent.

RLS Policy Summary
Table
Anon (public)
Authenticated admin
projects
SELECT where is_published = true
All operations
phases
SELECT
All operations
plots
SELECT
All operations
plot_images
SELECT
All operations
plot_documents
SELECT (file_url only, no signed URL)
All operations
plot_charges
SELECT
All operations
landmarks
SELECT
All operations
callback_leads
INSERT only
SELECT, UPDATE
site_visit_bookings
INSERT only
SELECT, UPDATE
admins
None
SELECT own row only

callback_leads and site_visit_bookings are INSERT-only for anon — a public user can submit a lead but cannot read any other lead. Reading and updating (for CRM push status) is admin only.

NAVA BY XSQUARED  
WEBSITE DESIGN CONSTRAINTS & BRAND RULES
Prepared from: NAVA Brand Identity Design Document (DMNSN Agency, January 2025)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. COLOUR PALETTE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 
The brand palette consists of four core colours. Each colour occupies
an equal 25% share of the brand spectrum.
 
 BRICK GREY     — A warm, desaturated sandy-grey.
 INDIAN RED     — A medium terracotta/brick red.
 PICKLE RED     — A deep, dark burgundy-red.
 FOREST GREEN   — A deep teal-green (blue-green; not lime, not olive).
 
IMPORTANT: The colour values extracted from the source PDF contain OCR
errors and cannot be relied upon. All exact HEX, RGB, and PANTONE
values must be taken directly from the brand source files provided
by DMNSN. Do not approximate or guess from this document.
 
NEUTRAL EXTENSIONS
Black and White are approved for use as per the greyscale rules
in the brand guide.
 
COLOUR RULES
 
 - The four brand colours carry equal visual weight. No single colour
   should dominate the others disproportionately across the design.
 
 - Colours may be used at reduced opacity but must not be tinted,
   shifted in hue, or blended with each other to produce new colours
   outside the approved palette.
 
 - The spectrum gradient (a blend running from Brick Grey through
   Indian Red, Pickle Red, to Forest Green) is an approved brand
   element and may be used as a gradient asset where appropriate.
 
 - Only the four approved logo colour treatments are permitted:
   full colour, greyscale, black on white, white on black.
 
 - Do not introduce any colour outside the approved brand palette.
 
 
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
2. TYPOGRAPHY
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 
PRIMARY TYPEFACE: DIN
 - Approved weights: Regular, Medium, Bold.
 - Leading (line-height) should be tight — reference ratio is 110/110.
 - Letter-spacing (tracking) must not be adjusted beyond default 0.
 - Designed for large sizes. Use at large sizes with tight leading.
 - Never use italics.
 
SECONDARY TYPEFACE: Poppins
 - Approved weights: Light, Medium, Bold.
 - Leading reference ratio is 68/68.
 - Designed for smaller sizes and body copy.
 - Never use italics.
 
GENERAL TYPOGRAPHY RULES
 - Italics are to be avoided in most situations across the entire design.
 - Italic variants are never permitted in any headline.
 - Do not introduce any typeface outside DIN and Poppins.
 - Do not use any weight outside the approved sets listed above.
 
 
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
3. LOGO USAGE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 
CLEAR SPACE
 - The minimum clear space around the logo on all four edges equals
   half the height of the logotype. This zone must never be violated
   by any text, graphic, or UI element.
 - Clear space rule applies regardless of size or context.
 
APPROVED COLOUR TREATMENTS (logos only)
 - Full colour (brand colours as per source files)
 - Greyscale
 - Black logo on white background
 - White logo on black background
 
LOGO INTEGRITY RULES
 - Do not distort, rotate, stretch, skew, or apply visual effects
   to the logo.
 - Do not recreate the logo in any typeface. Use only approved
   logo files provided by DMNSN.
 - Do not place the logo on backgrounds that reduce its legibility.
 - Negative space around the logo is intentional. Do not crowd it.
 
BRAND COLLABORATION FORMAT
When a project name is displayed alongside the NAVA logo, only two
approved arrangements exist:
 Set 1 — NAVA logo + Project name alongside.
 Set 2 — Project name large + "BY NAVA" below.
No other arrangement is approved.
 
LOGO VARIANT SELECTION
The brand provides two logo designs:
 Design 1 — Kannada script version.
 Design 2 — Romanised "nava" version.
The specific variant to be used for the website will be confirmed
before design work begins.
 
 
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
4. GENERAL DESIGN PRINCIPLES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 
 - The brand identity is built on the Golden Ratio. Proportional
   decisions — spacing, component sizing, layout grids — should
   respect Golden Ratio proportions wherever applicable.
 
 - Negative and positive space usage is a core brand principle.
   Layouts must not be cluttered. The logo and brand elements
   need breathing room to command attention.


