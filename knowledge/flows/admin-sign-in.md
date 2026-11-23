---
id: flows/admin-sign-in
type: flow
title: Admin sign-in
summary: Email+password on the browser client, then proxy guardAdmin (member check, forced password change, host match, platform split) and the (dash) layout's requireMember.
files:
  - web/app/(admin)/admin/login/page.tsx
  - web/proxy.ts
  - web/app/(admin)/admin/change-password/
  - web/app/api/admin/change-password/route.ts
  - web/app/(admin)/admin/(dash)/layout.tsx
  - web/lib/admin.ts
tables:
  - public.members
  - public.companies
  - public.company_subscriptions
depends_on:
  - modules/admin-shell
  - modules/proxy-and-tenancy
  - modules/lib-auth
  - modules/api-admin
updated: 2026-11-23
---

# Admin sign-in

One step, no second factor, no email (owner-approved; see
[security-model](../decisions/security-model.md)).

## Steps
1. **Login form** — `login/page.tsx` `handleSubmit`: `createBrowserClient().auth.signInWithPassword`.
   The cookie session is written by `@supabase/ssr`. Any error shows one message
   ("Invalid email or password.") so addresses cannot be enumerated. Success:
   `router.push('/admin')` + `router.refresh()`.
2. **Proxy routing** — `web/proxy.ts` `proxy()`: `adminScopeFromHost(host)` (`lib/tenant.ts`).
   On an admin host, `/` redirects to `/admin` and `/admin*` goes to `guardAdmin`. On bare
   localhost `/admin*` goes to `guardAdmin` at platform scope. On a public tenant host
   `/admin*` is rewritten to `/admin-not-available`. Matcher excludes `/api`, `_next`, files.
3. **Session** — `guardAdmin`: `createServerClient` over request cookies, `auth.getUser()`.
   No user: only `/admin/login` passes; everything else redirects there.
4. **Membership** — select `members id, company_id, must_change_password` where
   `id = user.id and is_active` (RLS `members_self_read`). No row: login page only.
5. **Forced change gate** — `must_change_password` true: only `/admin/change-password`
   passes; everything else (including `/admin/login` and `/admin`) redirects there. Checked
   before host match so no admin page renders first. Not forced: the change page still passes.
6. **Change password** (when forced) — `change-password/page.tsx` re-checks user + active
   member, renders `ChangePasswordForm`, which POSTs `/api/admin/change-password`. Route:
   active member check; `passwordProblem()` (`lib/password.ts`); new != current; verifies
   the current password on a non-persisting anon client (email from the session, never the
   body); service role `auth.admin.updateUserById`; then service role
   `members.update({must_change_password:false})`. Client pushes `/admin` again.
7. **Host match** — company member (`company_id` not null): reads own `companies.slug`; on
   the platform host or another tenant's admin host, redirect to
   `{ownSlug}.admin.{root}/admin/projects` (or `.admin.localhost`). Staff may use any host.
8. **Platform split** — `/admin/platform/**` only for staff on the platform host and NOT
   acting (acting = staff + UUID in `bsft_acting_company` cookie); otherwise redirect to
   `/admin/projects`.
9. **Landing** — `/admin/login` or `/admin`: staff on platform host, not acting ->
   `/admin/platform`; everyone else -> `/admin/projects`.
10. **Layout** — `(dash)/layout.tsx` `requireMember()` (`lib/admin.ts`): user + active member
    else `/admin/login`; resolves `company` (own company; for staff: acting cookie, then
    tenant host slug). Repeats `must_change_password` redirect. Reads `company_subscriptions`
    and renders `SubscriptionLock` for non-staff when status is not `active`.

## Failure cases
- Wrong password / unknown email: same generic message.
- Auth user without an active member row: bounced to login on every request (RLS denies data anyway).
- Deactivated member: same as above at the next request; existing session cookie is useless.
- Lost password: no self-service; staff reset via `/api/admin/companies/[id]/owner-password`
  ([password-reset](password-reset.md)), which re-arms `must_change_password`.
- `/api/*` routes are outside the proxy: each admin route re-checks the member itself.
