---
id: modules/api-public
type: module
title: Public and infrastructure API routes
summary: Enquiry and SaaS-lead intake, private document signing, signed upload URLs and the daily lifecycle cron.
pattern: server
files: [web/app/api/enquiries/, web/lib/enquiry-target.ts, web/lib/enquiry-target.test.ts, web/app/api/saas/, web/app/api/docs/, web/app/api/storage/, web/app/api/cron/]
tables: [public.enquiries, public.submission_events, public.saas_leads, public.companies, public.office_units, public.project_documents, public.unit_documents, public.units, public.projects, public.company_subscriptions, public.members, public.activity_log]
depends_on: [modules/lib-supabase, modules/uploads, modules/db-functions]
used_by: [modules/public-site, modules/marketing, modules/uploads, flows/unit-enquiry, flows/document-download, flows/file-upload, flows/subscription-lifecycle]
updated: 2026-11-25
---

# Public and infrastructure API routes

## Purpose
Routes that are not admin screens' back ends: anonymous writes that must not have an anon RLS
policy, the only public read path for the private `documents` bucket, the upload signer, and the
cron. All use an inline service-role client and run on `nodejs`. (`/api/og` belongs to
[seo](seo.md).)

## Routes
- **`POST /api/enquiries`** (`enquiries/route.ts`) — anonymous. Validates name (2–80), phone
  (`^[\d+][\d\s-]{7,17}$`), `kind` ∈ callback/site_visit/unit_enquiry, `companyId` present.
  Rate limit: HMAC-SHA256(ip, key = service-role key) truncated to 40 hex, ≥ 6 rows in
  `submission_events` for that hash in 60 min → 429. Checks the company exists, inserts
  `enquiries`, then inserts a `submission_events` row. Caller: `components/unit/EnquiryForm.tsx`.
- **`POST /api/saas/lead`** (`saas/lead/route.ts`) — anonymous, marketing site. Same phone regex,
  optional email, same per-IP limit (6/h), inserts `saas_leads` (`status:'new'`) and a
  `submission_events` row with `kind:'saas_lead'`. Caller: `components/marketing/LeadForm.tsx`.
- **`GET /api/docs/[id]`** (`docs/[id]/route.ts`) — anonymous (members also reach drafts, see gotchas). `id` is a `project_documents` OR a
  `unit_documents` row (unit → `units.project_id`). Gate: `rpc('project_is_public')`
  (published AND `company_is_active`). Then `createSignedUrl` on `documents` for 300 s and a 302
  with `Cache-Control: no-store`. Uses `storagePathOf` so stored values may be a bare path or a URL.
- **`POST /api/storage/upload-url`** — active members only; see [uploads](uploads.md) and
  [file-upload](../flows/file-upload.md).
- **`GET|POST /api/cron/lifecycle`** — daily at 03:30 UTC (`web/vercel.json`). Requires
  `Authorization: Bearer $CRON_SECRET`; with no secret it runs in dev but returns 500 in
  production. Suspend → soft delete → purge; see
  [subscription-lifecycle](../flows/subscription-lifecycle.md). `maxDuration = 60`.

## Invariants and gotchas
- No anon INSERT policy exists on `enquiries` or `saas_leads`; these routes are the only writers.
  `submission_events` has RLS on and no policies (service role only).
- Turnstile is NOT verified: `LeadForm` sends `captcha_token` and `device_id`, and
  `/api/saas/lead` reads neither. `/api/enquiries` gets no token at all.
- `LeadForm` shows its "already have your request" text only when `error === 'rate_limited'`; the
  route's 429 body is a sentence, so rate-limited visitors see the generic failure.
- `/api/enquiries` does not check that `projectId`/`unitId` belong to `companyId`, nor that the
  company is active (a paused tenant's form can still write if the page is cached).
- `/api/saas/lead` caps neither name nor company length; the IP falls back to `'unknown'`, so all
  header-less callers share one bucket.
- `/api/docs/[id]` serves anonymous callers PUBLISHED projects only. The admin document links
  (`ProjectDocuments`, `UnitMedia`) point here too, so a draft (or a paused company's) document is also served
  to a signed-in caller who is an active member, past the forced password change, and can read the project
  row under RLS (`staffCanRead`).
- The rate-limit row is written after the insert succeeds; failed inserts do not count.

## Entry points
`/api/enquiries`, `/api/saas/lead`, `/api/docs/{id}`, `/api/storage/upload-url`,
`/api/cron/lifecycle`.
