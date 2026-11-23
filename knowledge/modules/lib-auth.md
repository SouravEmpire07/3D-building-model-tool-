---
id: modules/lib-auth
type: module
title: Admin identity, passwords and plan limits
summary: requireMember() and projectRank() (who the admin caller is and what they may do), the hand-over password generator, and the readable layer of plan limits.
pattern: server
files: [web/lib/admin.ts, web/lib/password.ts, web/lib/limits.ts]
tables: [public.members, public.companies, public.project_members, public.company_subscriptions, public.projects]
depends_on: [modules/lib-supabase, modules/proxy-and-tenancy, modules/db-functions]
used_by: [modules/admin-shell, modules/platform-console, modules/api-admin, modules/admin-projects, modules/admin-structure, modules/admin-inventory, modules/admin-mapping, modules/admin-company, flows/act-as-company, flows/password-reset, flows/company-provisioning, flows/admin-sign-in, flows/team-and-roles, modules/office]
updated: 2026-11-23
---

# Admin identity, passwords and plan limits

## `lib/admin.ts`
- `requireMember(): AdminContext {member, company, isStaff, acting}` — server only, session client.
  No user or no ACTIVE `members` row → `redirect('/admin/login')` (fails closed).
  - Company member: `company` = their own company; the acting cookie is IGNORED for them.
  - Staff (`company_id IS NULL`): `company` = the company named by `bsft_acting_company`
    (`readActingCompanyId`), else the company whose slug the host names (`adminScopeFromHost` →
    tenant), else null. Either way `acting = true`. `isStaff` stays true while acting.
  - Why host scoping exists: staff RLS sees every company, so without it a staff member on
    `acme.admin.*` would see every tenant's rows under Acme's banner. Company-scoped admin pages
    must filter by `ctx.company.id`, not rely on RLS.
- `projectRank(ctx, project)` mirrors `private.project_rank`: 4 staff or owner of the project's
  company, 3 admin, 2 editor, 1 viewer (from `project_members.role`), 0 none. `CAN_WRITE_RANK = 2`.
  UI hint only; RLS enforces the same thing.

## `lib/password.ts`
- `generatePassword()` — WebCrypto `getRandomValues`, rejection sampling (no modulo bias), 48-glyph
  alphabet without 0/O, 1/l/I, 5/S, 2/Z, 8/B; 4 groups of 4 joined by `-` (~89 bits). Used by
  `owner-password` and `invite`.
- `PASSWORD_MIN = 10`, `passwordProblem(pw)` (empty / < 10 / > 200) — used by `change-password`
  and the change-password form's `minLength`.
- Two other generators exist: `api/admin/companies/route.ts` (node `randomInt`, 56 glyphs) and
  `components/admin/platform/CreateCompany.tsx` (browser, `Uint32 % 56`). Same idea, different
  alphabets.

## `lib/limits.ts`
Readable twin of the DB triggers `private.enforce_project_limit()` (projects, on publish) and
`private.enforce_member_limit()` (members, active seats). The triggers are the enforcement;
this turns a decision into a sentence before the DB refuses.
- `loadSubscription` — no row ⇒ unlimited (fail-open, like `company_is_active`).
- `projectCap(sub, kind)` — `per_type`: missing kind = 0; `total`: `max_projects` (null = ∞).
- `canPublishProject(db, companyId, kind, exceptId?)` — counts PUBLISHED projects (per kind in
  per_type mode), excluding the project asked about. Used by the admin project page.
- `canAddMember(db, companyId)` / `memberUsage` — counts ACTIVE members. Used by `invite`.
- Call with a client that sees the whole company (service role, owner, staff); a viewer's
  session under-counts.

## Invariants and gotchas
- `requireMember` does not check `must_change_password`; the proxy and each layout do.
- `limits.ts` header points at `supabase/migrations/20260907000002_*.sql`, now in
  `_pre_baseline/`; the live trigger bodies are in the baseline migration.
- Lowering a cap below usage is legal: `used > cap` means "no more", never "unpublish".

## Entry points
Imported by admin layouts/pages and admin API routes. See
[security-model](../decisions/security-model.md), [act-as-company](../flows/act-as-company.md).
