---
id: modules/platform-console
type: module
title: Platform console (super admin)
summary: The platform-staff surface at /admin/platform — company ledger, create company, manage one company, BookSFT sales leads.
pattern: server
files: [web/app/(admin)/admin/(platform)/, web/components/admin/platform/]
tables: [public.companies, public.company_subscriptions, public.members, public.projects, public.units, public.enquiries, public.landmarks, public.saas_leads]
depends_on: [modules/lib-auth, modules/lib-supabase, modules/api-admin, modules/proxy-and-tenancy, modules/admin-shell, modules/app-shell]
used_by: [flows/company-provisioning, flows/act-as-company, flows/password-reset, flows/subscription-lifecycle]
updated: 2026-11-23
---

# Platform console (super admin)

## Purpose
The tool platform staff (`members.company_id IS NULL`) use to run the SaaS: see every client, create
one, edit its contract/limits/status, reset its owner's password, toggle its members, delete it, and
work the marketing-site pipeline (`saas_leads`). Lives on `admin.booksft.{root}` (or bare
`localhost/admin` in dev). It is a separate route group from the company admin `(dash)`, with its own
shell class `.pl-shell` and its own fonts.

## Key files
- `(platform)/layout.tsx` — force-dynamic shell. Calls `requireMember()`; redirects to
  `/admin/change-password` if `must_change_password`, to `/admin/projects` if not staff. Reads the
  `bsft_rail` cookie (rail collapsed) server-side. Loads Rethink Sans via `next/font/local`
  (`web/assets/fonts/`) and Newsreader from Google Fonts for headings.
- `(platform)/error.tsx`, `loading.tsx` — retry boundary (shows the error message) and row skeleton.
- `platform/page.tsx` — the company ledger. Session client reads all `companies`,
  `company_subscriptions`, `projects`, `members`; units are counted per company (8 at a time, head
  count + latest `updated_at`) because a plain select would hit the PostgREST row cap.
- `platform/companies/new/page.tsx` — create form host. Optional `?lead=` id is read SERVER-side with
  the service role to prefill name; `email`/`name` query params are typing shortcuts only.
- `platform/companies/[id]/page.tsx` — manage one company: Record, Owner, Members, Projects,
  DangerZone; right rail = StatusControl + LifecycleClock + usage readings.
- `platform/enquiries/page.tsx` — BookSFT leads, service-role read of `saas_leads` (limit 1000) plus
  the companies leads converted into.
- `components/admin/platform/`:
  - `CompanyLedger.tsx` — sortable/filterable client list; time-relative values arrive precomputed.
  - `CreateCompany.tsx` — form → `POST /api/admin/companies`; then (if from a lead)
    `PATCH /api/admin/saas-leads/{id}` `{status:'converted', converted_company_id}`; shows a one-time
    Handover (URLs + password). Generates its own default password client-side after mount.
  - `RecordForm.tsx` → `PATCH /api/admin/companies/{id}` with every record field (never `status`).
  - `StatusControl.tsx` → `PATCH /api/admin/companies/{id}` `{status}` only, confirmed in place.
  - `OwnerPanel.tsx` → `POST .../owner-password`; shows the password once. Names `owners[0]`, the
    OLDEST active owner, because that is the row the route resets.
  - `MembersPanel.tsx` → `PATCH .../members` `{memberId, isActive?, isOwner?}`.
  - `DangerZone.tsx` → `DELETE /api/admin/companies/{id}` with the typed slug; shows `authErrors`.
  - `LeadTable.tsx` → `PATCH`/`DELETE /api/admin/saas-leads/{id}`; "Convert" links to
    `companies/new?lead=…`.
  - `LifecycleClock.tsx` (pure), `record.ts` (labels, `lifecycle()` projection, `limitState`,
    money formatting, `PURGE_AFTER_DAYS = 30` mirrored from the cron), `bits.tsx` (CopyButton,
    Message, `EnterButton` wrapping `EnterCompanyButton` from `components/admin/ActingCompanyBar.tsx`),
    `PlatformNav.tsx` (rail/drawer, rail cookie, sign-out via browser client, "Leave company").

## Data access
Reads: server components with `createServerClient()` (staff RLS sees every row), except
`saas_leads` (service role, see gotchas). Writes: ONLY through `/api/admin/*` routes
([api-admin](api-admin.md)); no client component writes Supabase directly.

## Invariants and gotchas
- Gating is three-deep: `proxy.ts` refuses `/admin/platform/**` unless staff + platform host + no
  acting cookie; the layout re-checks staff and the password flag; every API route re-checks the
  caller's member row. The enquiries/new pages rely on the first two before using the service role.
- Because proxy bounces platform pages whenever the acting cookie is set, the layout's `acting`
  strip in `PlatformNav` and the ledger's "Inside now" marker are effectively unreachable.
- The service-role reads of `saas_leads` are justified in comments by "no policy admits a browser
  session" — the baseline does have `saas_leads_staff_all` (staff, all). The comment is stale; the
  service role is harmless but unnecessary.
- Subscription statuses are `active | suspended | deleted` (CHECK constraint), not the
  trialing/past_due/canceled set CLAUDE.md lists.
- `.pl-*` control colours must be set in the unlayered block at the end of `globals.css` (see
  CLAUDE.md "CSS layers"); `.pl-shell` sets `accent-color`.
- The ledger's `projects`/`members` selects are not paginated; they would under-report past the
  PostgREST row cap (units were fixed, these were not).

## Entry points
`/admin/platform`, `/admin/platform/companies/new`, `/admin/platform/companies/{id}`,
`/admin/platform/enquiries`. Flows: [company-provisioning](../flows/company-provisioning.md),
[act-as-company](../flows/act-as-company.md), [password-reset](../flows/password-reset.md),
[subscription-lifecycle](../flows/subscription-lifecycle.md).
