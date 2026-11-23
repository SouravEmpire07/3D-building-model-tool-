---
id: flows/act-as-company
type: flow
title: Staff acting as a company
summary: Platform staff enter one company's admin through an httpOnly cookie written only by /api/admin/act-as, which requireMember() honours for staff alone.
files: [web/app/api/admin/act-as/route.ts, web/lib/acting-company.ts, web/lib/admin.ts, web/proxy.ts, web/components/admin/platform/bits.tsx, web/components/admin/ActingCompanyBar.tsx]
tables: [public.members, public.companies]
depends_on: [modules/proxy-and-tenancy, modules/lib-auth, modules/api-admin, modules/platform-console, modules/admin-shell]
updated: 2026-11-23
---

# Staff acting as a company

Scoped support access: a staff member uses one company's admin exactly as its owner would.
There are two ways to be "inside": the cookie (this flow) or simply opening the company's own
admin host `{slug}.admin.{root}`, which `requireMember()` also scopes to.

## Entering
1. **Button.** On `/admin/platform/companies/{id}`, `EnterButton` (`platform/bits.tsx`) renders
   `EnterCompanyButton` (`components/admin/ActingCompanyBar.tsx`), whose `actAs(id)` POSTs
   `/api/admin/act-as` `{companyId}`.
2. **Route** (`act-as/route.ts`, session client only, no service role): `getUser()` → 401; own
   `members` row must be `is_active && company_id === null` → else 403; `isUuid(companyId)` → else
   400; `companies` lookup (staff RLS `companies_member_read`/`companies_staff_all`) → else 404.
   Sets cookie `bsft_acting_company = company.id` with `actingCompanyCookieOptions()`: httpOnly,
   `sameSite=lax`, `path=/`, `secure` in production, `maxAge` 12 h.
3. **Navigate.** The button pushes `/admin/projects`.
4. **Proxy** (`guardAdmin`): staff may browse any admin host; `acting` = staff + UUID-shaped
   cookie. Any `/admin/platform/**` request while acting is redirected to `/admin/projects`, and
   `/admin` / `/admin/login` resolve to `/admin/projects`.
5. **Scope.** `requireMember()` (`lib/admin.ts`): for a staff member only, `readActingCompanyId()`
   → load that company → `company` set, `acting = true`. A company member carrying the cookie is
   ignored. `isStaff` stays true, so `projectRank` returns 4 everywhere.
6. **UI.** The `(dash)` layout renders `ActingCompanyBar` (coal band, company name, host, Leave)
   and the AdminNav in acting state. Pages must filter by `ctx.company.id`: staff RLS still sees
   every company, the cookie does not narrow the database.

## Leaving
7. `ActingCompanyBar` → `actAs(null)` → `POST /api/admin/act-as` `{companyId: null}`. Handled
   BEFORE the staff check: anyone signed in may clear it (`maxAge: 0`).
8. Then it navigates to `platformAdminUrl(host)` — a full `window.location.assign` when that is a
   different origin (leaving a tenant admin host). `PlatformNav` has a second Leave control.

## Failure cases and gotchas
- The cookie is a scope, not a grant: every API route still authorises from the caller's member
  row, and RLS from `private.is_staff()`.
- Cookie naming/UUID regex are duplicated in `proxy.ts`; a forged UUID only matters for staff,
  who already see everything.
- A cookie naming a deleted company: proxy still treats the session as acting (platform pages
  blocked) while `requireMember` falls back to host scope — leave via the bar to clear it.
- Because proxy blocks platform pages while acting, the console's own "Working inside" strip and
  "Inside now" marker never render.
- Writes made while acting run under the staff user's own session; nothing records that they
  were made "as" the company.
