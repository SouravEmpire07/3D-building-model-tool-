API and Integration Design

Architecture Decision — Next.js API Routes Over Supabase Edge Functions
This is worth stating explicitly upfront. Everything server-side runs in Next.js API Routes on Vercel, not Supabase Edge Functions. One codebase, one runtime, one deployment. Supabase Edge Functions run on Deno and add operational complexity without meaningful benefit at this scale. The only Supabase server-side primitives we use are RLS policies and the service role key inside API routes.
Supabase is used in three ways: directly from the browser for all public data reads (RLS protects everything), directly from the admin browser for all CRUD mutations (RLS + auth session handle authorization — no API routes needed for that), and via service role key inside API routes for lead writes and storage operations.

API Route Inventory
Public routes — no authentication:
Route
Method
Purpose
/api/otp/send
POST
Trigger Twilio OTP to a phone number
/api/otp/verify
POST
Verify code, return short-lived JWT
/api/leads/callback
POST
Save callback lead, push to CRM
/api/leads/site-visit
POST
Save site visit booking, push to CRM

Admin routes — Supabase session required:
Route
Method
Purpose
/api/storage/upload-url
POST
Generate signed upload URL for file uploads

Internal route — Vercel Cron, secret-protected:
Route
Method
Purpose
/api/cron/retry-crm
POST
Retry CRM push for failed leads

All admin data mutations (create project, update plot, set status, etc.) go directly from the browser to Supabase via the authenticated client. RLS handles authorization. No API routes needed for those.

Route Contracts
POST /api/otp/send
Request:
  { phone: string }         // E.164 format: "+919876543210"

Response (success):
  { success: true }

Response (failure):
  { success: false, error: "invalid_phone" | "rate_limited" | "service_error" }

Server behaviour:
  - Validate phone is E.164 format
  - Call Twilio Verify: createVerification(phone, "sms")
  - Return success — do NOT write to DB
  - Twilio enforces rate limiting (1 request per phone per 60s)
  - Never confirm whether a phone number exists
POST /api/otp/verify
Request:
  { phone: string, code: string }     // code is 6 digits

Response (success):
  { verified: true, token: string }   // JWT, 10-minute expiry

Response (failure):
  { verified: false, error: "wrong_code" | "expired" | "max_attempts" }

Server behaviour:
  - Call Twilio Verify: checkVerification(phone, code)
  - If status === "approved":
      sign JWT { sub: phone, exp: now + 600 } with VERIFICATION_JWT_SECRET
      return the token
  - If status === "pending": wrong code
  - If Twilio returns max attempts reached: expired verification
  - Do NOT write to DB
  - Token lives in React state only — never localStorage
POST /api/leads/callback
Request: {
  name:                  string,        // required
  phone:                 string,        // required, E.164
  verification_token:    string,        // required, JWT from /api/otp/verify
  job_title?:            string,
  preferred_date?:       string,        // ISO date "2025-02-01"
  preferred_time_slot?:  "morning" | "afternoon" | "evening"
}

Response (success):
  { success: true, id: string }         // UUID of the DB record

Response (failure):
  { success: false, error: "invalid_token" | "expired_token" | "phone_mismatch" | "db_error" }

Server behaviour:
  1. Verify JWT: signature valid, not expired, sub matches phone field
     If any check fails: reject with appropriate error
  2. INSERT into callback_leads via service role client
  3. Attempt CRM push (fire-and-forget with 5s timeout)
  4. If CRM push succeeds: UPDATE pushed_to_crm = true, pushed_at = now()
  5. Return success regardless of CRM result
     (lead is safe in DB — cron handles retry)
POST /api/leads/site-visit
Request: {
  name:                  string,        // required
  phone:                 string,        // required, E.164
  verification_token:    string,        // required
  preferred_date:        string,        // required, ISO date
  preferred_time_slot:   "morning" | "afternoon" | "evening",  // required
  project_id?:           string,        // UUID — optional for general visit
  phase_id?:             string,        // UUID — optional
  plot_id?:              string         // UUID — only set if booked from plot detail
}

Response: same pattern as /api/leads/callback

Server behaviour: identical to callback route
  Additional: if project_id is provided, resolve project_name and
  phase_name from DB for the CRM payload (denormalized for CRM readability)
POST /api/storage/upload-url
Request headers:
  Cookie: sb-{ref}-auth-token=...       // Supabase session cookie

Request body: {
  bucket:        "site-plans" | "plot-gallery" | "plot-360" |
                 "plot-docs" | "brochures" | "thumbnails",
  path:          string,                // e.g. "{project-id}/{phase-id}/site-plan.jpg"
  content_type:  string                 // e.g. "image/jpeg", "application/pdf"
}

Response (success): {
  upload_url:  string,                  // Signed URL for PUT upload (60s expiry)
  public_url:  string                   // Final URL after upload completes
}

Response (failure):
  { error: "unauthorized" | "invalid_bucket" }

Server behaviour:
  1. Validate Supabase session — reject if unauthenticated
  2. Validate bucket is in allowed list
  3. Generate signed upload URL via service role
  4. Return both URLs
  Note: the actual file upload goes browser → Supabase Storage directly.
  It never passes through this route or Vercel servers.
POST /api/cron/retry-crm
Request headers:
  Authorization: Bearer {CRON_SECRET}

Server behaviour:
  1. Verify CRON_SECRET — reject if wrong
  2. Fetch unpushed callback leads:
       pushed_to_crm = false AND created_at < now() - interval '2 minutes'
  3. Fetch unpushed site visit bookings: same condition
  4. For each: attempt CRM push, update pushed_to_crm = true on success
  5. Return { callback_retried, callback_succeeded, visit_retried, visit_succeeded }

Vercel config (vercel.json):
  {
    "crons": [{
      "path": "/api/cron/retry-crm",
      "schedule": "*/10 * * * *"
    }]
  }

Note: Vercel Cron is available on the Pro plan.
The 2-minute buffer prevents racing the original submission attempt.

OTP + Lead Submission Flow


A few things the diagram shows that are worth calling out explicitly. The amber dashed arrow represents Twilio contacting the user's phone directly — it never passes through our servers. The dashed return arrows represent response payloads. The JWT token stays in React state only after Phase 2 — it is never written to localStorage. Phase 3 returns success to the browser regardless of whether the CRM push succeeded; the CRM failure path is handled entirely by the cron retry job.

CRM Payload Structure
The exact CRM endpoint and auth method aren't confirmed yet, so the push logic in the API routes uses an abstracted pushLeadToCRM() function. When the CRM details arrive, only that function changes. Nothing else in the codebase touches it.
What we send for a callback lead:
json
{
  "source": "nava_website",
  "type": "callback_request",
  "internal_id": "uuid",
  "submitted_at": "2025-01-15T10:30:00Z",
  "contact": {
    "name": "string",
    "phone": "+91XXXXXXXXXX",
    "job_title": "string | null"
  },
  "preference": {
    "date": "2025-01-20",
    "time_slot": "morning | afternoon | evening"
  }
}
What we send for a site visit booking:
json
{
  "source": "nava_website",
  "type": "site_visit",
  "internal_id": "uuid",
  "submitted_at": "2025-01-15T10:30:00Z",
  "contact": {
    "name": "string",
    "phone": "+91XXXXXXXXXX"
  },
  "preference": {
    "date": "2025-01-20",
    "time_slot": "morning | afternoon | evening"
  },
  "property": {
    "project_name": "NAVA Harihara | null",
    "phase_name": "Phase 1 | null",
    "plot_identifier": "P2-21 | null"
  }
}
The internal_id is the UUID of the DB record. The CRM should treat it as idempotent — if a retry sends a duplicate, the CRM ignores it. This prevents double-leads when the cron retries a push that partially succeeded.

Mapbox APIs
Three Mapbox services are used, all client-side:
Mapbox GL JS — renders the landing page map, custom logo markers, and the Directions route layer. Loaded as an npm package in Next.js, bundled at build time.
Mapbox Directions API — triggered when a customer clicks a landmark chip in the side panel. A single API call fetches the driving route between the landmark coordinates and the project coordinates. The route renders as a GeoJSON layer on the map. Only one route is active at a time — clicking a new landmark replaces the previous layer.
javascript
const getRoute = async (from, to) => {
  const url = `https://api.mapbox.com/directions/v5/mapbox/driving/
    ${from.lng},${from.lat};${to.lng},${to.lat}
    ?geometries=geojson&access_token=${MAPBOX_TOKEN}`
  const res = await fetch(url)
  const data = await res.json()
  return data.routes[0].geometry
}
No Mapbox Geocoding — admins enter coordinates directly. No address lookup needed.
Token security: the public Mapbox token is intentionally exposed client-side (this is how Mapbox works). Set URL allowlist restrictions in the Mapbox dashboard to permit requests only from the production domain. This prevents the token being copied and used elsewhere.

Storage Access Patterns
Bucket
Access
How
site-plans
Public read
Direct URL in <img> or Leaflet imageOverlay
plot-gallery
Public read
Direct URL in gallery
plot-360
Public read
Direct URL passed to Pannellum
brochures
Public read
Direct URL for download link
thumbnails
Public read
Direct URL in hover card and side panel
plot-docs
Signed URL
Generated server-side on customer click, 5-minute expiry

Plot documents use signed URLs because they are legal documents (title deeds, EC certificates). The URL cannot be bookmarked or shared usefully — it expires in 5 minutes. Generated via /api/storage/upload-url with the service role key.

File Upload Flow
1. Admin selects a file in the dashboard UI

2. Browser POST /api/storage/upload-url
   { bucket, path, content_type }

3. API validates session → generates Supabase signed upload URL
   Returns { upload_url, public_url }

4. Browser PUT file directly to Supabase Storage
   using upload_url (browser → Supabase, no Vercel in the path)

5. On success: browser saves public_url to the relevant DB field
   via Supabase browser client (RLS-protected)

   Examples:
   - Site plan uploaded → UPDATE phases SET site_plan_image_url, site_plan_width, site_plan_height
   - Gallery image → INSERT plot_images { plot_id, image_url, display_order }
   - Document → INSERT plot_documents { plot_id, display_name, file_url }

6. For site plans specifically:
   After step 4, browser loads the image to read dimensions:
   const img = new Image()
   img.onload = () => saveToDb(img.naturalWidth, img.naturalHeight)
   img.src = public_url
The file never passes through Vercel. No bandwidth cost on the Vercel side. Supabase storage bandwidth is metered but significantly cheaper.

Realtime Subscriptions
Used in two places:
Public site plan view — so customers see live plot status changes without refreshing:
javascript
const channel = supabase
  .channel(`phase-${phaseId}`)
  .on('postgres_changes', {
    event: 'UPDATE',
    schema: 'public',
    table: 'plots',
    filter: `phase_id=eq.${phaseId}`
  }, (payload) => {
    updatePolygonStatus(payload.new.id, payload.new.status)
    // Smooth color transition via GSAP on the polygon fill
  })
  .subscribe()

// Cleanup
return () => supabase.removeChannel(channel)
Admin polygon mapping tool — so concurrent admins see each other's polygon additions and edits. Same pattern, subscribes to INSERT and UPDATE on plots for the current phase.

Environment Variables
# Supabase (NEXT_PUBLIC_ = safe to expose in browser)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=          # Server only. Never expose.

# Twilio
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_VERIFY_SERVICE_SID=

# JWT signing for OTP verification tokens
VERIFICATION_JWT_SECRET=            # Random 256-bit secret. Rotate if compromised.

# Mapbox (NEXT_PUBLIC_ = safe to expose, URL-restricted in Mapbox dashboard)
NEXT_PUBLIC_MAPBOX_TOKEN=

# CRM (to be filled in when CRM details are confirmed)
CRM_API_BASE_URL=
CRM_API_KEY=

# Vercel Cron authentication
CRON_SECRET=                        # Random string. Verified on /api/cron/* routes.
NEXT_PUBLIC_ variables are bundled into the client JavaScript. Everything else is server-only and never reaches the browser. The service role key and JWT secret are the highest-sensitivity values — these allow bypassing RLS and forging verification tokens respectively.

