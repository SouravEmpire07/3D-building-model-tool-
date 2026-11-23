---
id: modules/admin-shell
type: module
title: Company admin shell
summary: Sign-in, forced/optional password change, and the (dash) layout that wraps every company-admin page with nav, acting-as chrome and subscription banner/lock.
pattern: old
files:
  - web/app/(admin)/admin/(dash)/layout.tsx
  - web/app/(admin)/admin/login/
  - web/app/(admin)/admin/change-password/
  - web/components/admin/AdminNav.tsx
  - web/components/admin/SignOutButton.tsx
  - web/components/admin/ActingCompanyBar.tsx
  - web/components/admin/SubscriptionState.tsx
tables:
  - public.members
  - public.companies
  - public.company_subscriptions
depends_on:
  - modules/lib-auth
  - modules/lib-supabase
  - modules/proxy-and-tenancy
  - modules/api-admin
used_by:
  - flows/admin-sign-in
  - flows/act-as-company
  - flows/password-reset
  - flows/subscription-lifecycle
  - modules/admin-projects
  - modules/admin-company
  - modules/platform-console
updated: 2026-11-23
---

# Company admin shell

## Purpose
The frame every company-admin page renders inside, plus the two pages that must render
WITHOUT it (login, change-password). The platform super-admin console is a separate shell
([platform-console](platform-console.md)); nothing here links to it except the acting-as exit.

## Key files
- `(dash)/layout.tsx` — server, `force-dynamic`. Calls `requireMember()` (`lib/admin.ts`),
  re-checks `member.must_change_password` (second belt after proxy), reads the
  `bsft_ca_rail` cookie for rail collapse, reads `company_subscriptions`
  (`status,expires_at,suspended_at,deleted_at`) for the scoped company, and renders
  `.ca-shell`: optional `ActingCompanyBar` / `UnscopedStaffBar`, `BillingNotice`, `AdminNav`,
  then `<main>` holding either the page or `SubscriptionLock`. Loads Rethink Sans locally and
  Newsreader from Google Fonts only on admin routes.
- `login/page.tsx` — client. `createBrowserClient().auth.signInWithPassword`, one generic
  error ("Invalid email or password."), then `router.push('/admin')`. No forgot-password link
  (there is no reset page; copy tells the user to ask the BookSFT admin).
- `change-password/page.tsx` — server. Requires a user AND an active `members` row, else
  `/admin/login`. Passes `forced = must_change_password` to `ChangePasswordForm.tsx`, which
  POSTs `{currentPassword,newPassword}` to `/api/admin/change-password` (see
  [api-admin](api-admin.md)); that route verifies the current password on a throwaway
  client, sets the new one with the service role, then clears the flag.
- `AdminNav.tsx` — client. Fixed item list from the layout (Projects, Landmarks, Enquiries,
  Team, Company; no platform item for anyone). Rail toggle writes `bsft_ca_rail` itself.
- `SignOutButton.tsx` — `auth.signOut()` on the browser client, then `/admin/login`.
- `ActingCompanyBar.tsx` — coal band/frame for staff inside a company. `actAs(id|null)`
  POSTs `/api/admin/act-as`. Exports `UnscopedStaffBar` (staff on a company page with no
  company scope) and `EnterCompanyButton` (used by the platform console via `platform/bits.tsx`).
  Leaving uses `window.location.assign` when the platform URL is another origin.
- `SubscriptionState.tsx` — `isPaused(b)` = row exists and `status !== 'active'`.
  `BillingNotice`: staff see "suspended/deleted" notice; anyone sees a contract-end warning
  when `expires_at` is within 21 days (urgent at 7). `SubscriptionLock` replaces the page
  body (the rail stays).

## Data access
- Layout: `createServerClient()` reads `company_subscriptions` (RLS `subs_read`: staff or
  own company). Missing row / error ⇒ `billing = null` ⇒ treated as active (fail-open, same
  as `public.company_is_active`).
- Login / sign-out: browser client auth only. No table writes in this module.

## Invariants and gotchas
- Login and change-password live OUTSIDE `(dash)` so the shell never renders before both
  gates clear. Proxy (`web/proxy.ts` `guardAdmin`) is the real gate; the layout repeats the
  `must_change_password` check.
- Lock applies only to non-staff (`locked = isPaused(billing) && !isStaff`); staff are the
  ones who un-suspend.
- Subscription status enum in code is `active | suspended | deleted` (`web/types/db.ts`).
  CLAUDE.md's "trialing/past_due" wording and "banner for past_due/suspended/trialing" are
  stale: the banner is an expiry warning, and non-active is a lock for members.
- Staff scope comes from `requireMember()`: acting cookie first, then the tenant admin host;
  `acting` is true in both cases. `showUnscoped` = staff with no company.
- The rail preference is a server-read cookie, never localStorage (no first-paint flash).

## Entry points
`/admin/login`, `/admin/change-password`, and every `/admin/*` page under `(dash)`.
See [admin-sign-in](../flows/admin-sign-in.md), [act-as-company](../flows/act-as-company.md).
