---
id: flows/company-provisioning
type: flow
title: Provisioning a company
summary: Staff create a tenant in one call — company row, subscription, owner auth user and member row with must_change_password — then hand over the password once.
files: [web/app/api/admin/companies/route.ts, web/components/admin/platform/CreateCompany.tsx, web/app/(admin)/admin/(platform)/platform/companies/new/page.tsx, web/app/api/admin/saas-leads/[id]/route.ts]
tables: [public.companies, public.company_subscriptions, public.members, public.saas_leads]
depends_on: [modules/platform-console, modules/api-admin, modules/lib-auth, modules/proxy-and-tenancy]
updated: 2026-11-23
---

# Provisioning a company

Sales-led: there is no self-signup and the app sends no email. A super admin creates the whole
tenant and reads the owner's password out to them.

## Steps
1. **Open the form.** `/admin/platform/companies/new` (optionally `?lead={saas_leads.id}` from
   `LeadTable`'s "Convert"). Gated by `proxy.ts` (staff, platform host, not acting) and the
   `(platform)` layout (`requireMember`, staff, password flag clear). With a lead id, the page reads
   `saas_leads` with the service role to prefill the company name.
2. **Fill it.** `CreateCompany.tsx`: name → slug (`slugify`, ≤40, `isValidCompanySlug`), owner
   email, a password generated in the browser after mount (editable, ≥10), limit mode
   (`total` + `maxProjects` or `per_type` + per-kind caps), `maxMembers`, expiry date, grace days
   (default 14), contract amount/period, per-project amount, currency. Submit is disabled until
   coherent (amount needs a period).
3. **`POST /api/admin/companies`** (`companies/route.ts`):
   - caller: session `getUser()`; own `members` row must be `is_active && company_id === null`
     (else 403). Does NOT check the caller's `must_change_password`.
   - validates every field; expiry stored as `{date}T23:59:59.999Z`; `per_type` needs ≥1 kind.
   - service-role client; refuses (409) if `members.email` already exists.
4. **Write 1 — `companies`** insert `{slug, name}`. Unique clash (`23505`) → 409. CHECKs
   `companies_slug_format` / `companies_slug_reserved` back up the slug rules.
5. **Write 2 — `company_subscriptions`** insert `{status:'active', project_limit_mode,
   max_projects | max_projects_by_kind, max_members, expires_at, suspend_grace_days, contract_*,
   per_project_amount, currency, notes}`. Failure → rollback.
6. **Write 3 — auth user** `auth.admin.createUser({email, password, email_confirm: true})`
   (confirmed, since nothing can be mailed). Existing email → rollback + 409.
7. **Write 4 — `members`** insert `{id: auth user id, company_id, email, is_owner: true,
   is_active: true, must_change_password: true}`. Trigger `members_enforce_limit`
   (`private.enforce_member_limit`) runs; failure → rollback including `deleteUser`.
8. **Response** `{id, slug, name, tenantHost, tenantUrl, adminHost, adminUrl, ownerEmail,
   password}` from `tenantUrls(slug, host)`. The password is never logged or stored.
9. **Lead bookkeeping** (only with a lead): `CreateCompany` calls
   `PATCH /api/admin/saas-leads/{leadId}` `{status:'converted', converted_company_id}`; a failure
   shows a warning but the company stands.
10. **Handover** screen shows URLs + password with copy buttons. The site is live at once:
    wildcard DNS means a `companies` row is the whole provisioning.
11. **First sign-in.** Owner signs in at `{slug}.admin.{root}/admin/login`; `proxy.ts` sees
    `must_change_password` and pins them to `/admin/change-password` →
    [password-reset](password-reset.md) step "forced change".

## Failure cases
- `rollback()` deletes newest-first: auth user (best effort), `members`, `company_subscriptions`,
  `companies` by company id. There is no SQL transaction across PostgREST + GoTrue.
- Lost response = lost password: staff reset it from Manage → Owner (`owner-password`).
- A company with no subscription row still reads as active to `company_is_active` and as
  unlimited to `lib/limits.ts`; PATCH on the company later inserts one with defaults.
