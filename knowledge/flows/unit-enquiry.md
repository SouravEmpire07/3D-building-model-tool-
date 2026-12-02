---
id: flows/unit-enquiry
type: flow
title: Unit enquiry
summary: A buyer's callback / unit enquiry from EnquiryForm through POST /api/enquiries (validation, HMAC per-IP rate limit, service-role insert) to the admin Enquiries list.
files:
  - web/components/unit/EnquiryForm.tsx
  - web/app/api/enquiries/route.ts
  - web/lib/enquiry-target.ts
  - web/app/(admin)/admin/(dash)/enquiries/page.tsx
  - web/components/admin/EnquiryList.tsx
  - web/app/api/admin/enquiries/[id]/route.ts
tables:
  - public.enquiries
  - public.submission_events
  - public.companies
  - public.projects
  - public.units
  - public.office_units
depends_on:
  - modules/public-site
  - modules/api-public
  - modules/admin-company
  - modules/api-admin
  - decisions/security-model
updated: 2026-11-25
---

# Unit enquiry

1. **Form** — `components/unit/EnquiryForm.tsx` (client). Rendered on the project landing
   (`companyId`, `projectId`; kind `callback`) and on the unit page only when the unit's status is
   `available` (`unitId` too; kind `unit_enquiry`). Fields: name, phone, optional note. Client-side
   pre-checks mirror the server (name 2–80 chars, phone `^[\d+][\d\s-]{7,17}$`) only to save a round
   trip. No Turnstile, no device id.
2. **Request** — `fetch('POST /api/enquiries')` with JSON `{companyId, projectId, unitId, note, name,
   phone, kind}`. `/api/*` is outside the proxy matcher, so no tenant rewrite or gate applies.
3. **Validation** — `app/api/enquiries/route.ts` `POST` (`runtime = 'nodejs'`): malformed JSON ⇒ 400;
   name length, phone regex, `kind ∈ {callback, site_visit, unit_enquiry}`, non-empty `companyId`
   ⇒ 400 with a buyer-readable message. `note` trimmed to 500 chars.
4. **Rate limit** — `ipHash(req)`: first `x-forwarded-for` hop (else `x-real-ip`, else `unknown`),
   HMAC-SHA256 keyed with `SUPABASE_SERVICE_ROLE_KEY`, first 40 hex chars. Counts
   `public.submission_events` rows with that `ip_hash` in the last 60 min; ≥ 6 ⇒ 429.
   `submission_events` has RLS enabled and NO policies, so only the service role touches it.
5. **Company check** — service-role read of `companies` by `companyId`; missing ⇒ 400 "Malformed".
   **Target check** (Phase 5, decision P6) — reads the named project (`id, company_id, kind` +
   `project_is_public`) and unit (`units.id, project_id` + `office_units.office_status`), then
   `validateEnquiryTarget` (`lib/enquiry-target.ts`, pure, unit-tested): a unit needs its project;
   the project must be this company's and published; the unit must belong to it; an office unit must
   be `available` or `notice` (P7). Any refusal ⇒ the same 400 "Malformed". A lookup that fails for any reason other
   than a malformed id (22P02) ⇒ 500 "Could not save that. Please try again." (`enquiryLookupFailed`), so a database
   hiccup never loses a genuine lead as "malformed".
6. **Insert** — service-role insert into `public.enquiries` (`company_id, project_id, unit_id, kind,
   name, phone, note`). There is deliberately NO anon INSERT policy on `enquiries` (table grants
   alone would allow it; RLS blocks it), so this route is the only public write path. Insert error
   ⇒ 500. FKs: `company_id` cascade on company delete; `project_id` / `unit_id` SET NULL on delete.
7. **Bookkeeping** — then inserts `submission_events {kind, ip_hash, phone}` (result not checked) and
   returns `{ ok: true }`; the form shows "Thanks — we'll be in touch."
8. **Admin read** — `app/(admin)/admin/(dash)/enquiries/page.tsx` (force-dynamic):
   `requireMember()`, then `createServerClient()` select `enquiries` newest first (limit 300),
   additionally filtered `company_id = scope` because staff RLS sees all companies. RLS
   `enquiries_member_read`: staff, or `can_read_project(project_id)` when a project is set, or same
   company when `project_id` is null. `EnquiryList.tsx` shows name, `tel:` link, kind, project name
   and, when `unit_id` is set, the unit's identifier (page reads `units id,identifier` for those ids; P10).
9. **Admin delete** — `EnquiryList` calls `DELETE /api/admin/enquiries/{id}` (there is no DELETE
   policy). The route checks an active `members` row and same company (or staff), then deletes with
   the service role. It requires `must_change_password` false but does not check project rank, so any active member,
   viewer included, can delete any enquiry of their company.

## Failure cases and gaps
- Over the limit ⇒ 429 "Too many enquiries from this connection."
- The count-then-insert is not atomic: parallel requests can exceed 6 per hour.
- The company is not checked for an active subscription (a paused company's published project is
  hidden by `project_is_public`, so its project enquiries are refused; company-wide ones are not).
- No CRM push exists; the DB insert is the whole delivery. No email or notification is sent.
- Turnstile is not verified anywhere (see [security-model](../decisions/security-model.md)).
