---
id: modules/api-admin
type: module
title: Admin API routes
summary: Every route under /api/admin — who may call it, how the caller's member row is checked, which client it uses and which tables it touches.
pattern: server
files: [web/app/api/admin/]
tables: [public.members, public.companies, public.company_subscriptions, public.enquiries, public.saas_leads]
depends_on: [modules/lib-supabase, modules/lib-auth, modules/proxy-and-tenancy, modules/uploads]
used_by: [modules/platform-console, modules/admin-shell, modules/admin-company, flows/company-provisioning, flows/act-as-company, flows/password-reset, flows/subscription-lifecycle, flows/team-and-roles]
updated: 2026-11-23
---

# Admin API routes (`web/app/api/admin/`)

## Purpose
The server-side half of every admin action that RLS cannot (or should not) do from the browser:
creating auth users, setting passwords, deleting rows that have no DELETE policy, and the httpOnly
acting cookie. All run `runtime = 'nodejs'`.

## The common shape (and why it matters)
`/api/*` is outside the `proxy.ts` matcher, so NONE of the admin gates (session, active member,
forced password change, host match) apply here. Each route therefore:
1. builds `createServerClient()` (cookie session) and calls `auth.getUser()` → 401 if none;
2. reads the CALLER's own `members` row with that session client (`members_self_read` lets them) —
   never a role or company id from the body;
3. only then, if it needs to, builds an inline service-role client
   (`createClient(URL, SUPABASE_SERVICE_ROLE_KEY, {persistSession:false})`). There is no shared
   service-role helper; each route defines its own `serviceClient()`/`admin()`.

## Routes

| Route | Caller allowed | Member check | Client for the work | Tables / auth |
|---|---|---|---|---|
| `POST act-as` | leave: anyone signed in; enter: staff | `is_active && company_id === null` (enter only) | session only (staff RLS sees companies) | reads `companies`; sets/clears cookie `bsft_acting_company` |
| `POST change-password` | any active member | `is_active` | throwaway anon client verifies current password; service role writes | `auth.admin.updateUserById`, `members.must_change_password = false` |
| `POST companies` | staff | `is_active && company_id === null` | service role | insert `companies`, `company_subscriptions`, auth user, `members`; manual rollback |
| `PATCH companies/[id]` | staff | same | service role | update `companies.name`; update or insert `company_subscriptions` |
| `DELETE companies/[id]` | staff | same + body `slug` must equal the company's slug | service role | storage `{id}/…` in the 4 v2 buckets, delete `companies` (cascades), delete auth users |
| `PATCH companies/[id]/members` | staff | same | service role | update `members.is_active/is_owner`; target must belong to `[id]`; refuses removing the last active owner (409) |
| `POST companies/[id]/owner-password` | staff | same AND `must_change_password === false` | service role | `auth.admin.updateUserById` on the oldest active owner; `members.must_change_password = true` |
| `DELETE enquiries/[id]` | staff: any; member: own company | `is_active`; row `company_id` compared after a service read | service role (no DELETE policy on `enquiries`) | delete `enquiries` |
| `POST invite` | staff, or an active company OWNER | `is_active`, `is_owner` unless staff | service role | `auth.admin.listUsers/createUser/updateUserById`, `canAddMember` (lib/limits), upsert `members` |
| `PATCH/DELETE saas-leads/[id]` | staff | `is_active && company_id === null` | service role | update/delete `saas_leads`; checks `converted_company_id` exists in `companies` |

## Invariants and gotchas
- Only `owner-password` checks the CALLER's `must_change_password`. Every other privileged route
  (companies create/patch/delete, members, invite, saas-leads) lets a member still holding a
  handed-over password act — contrary to the CLAUDE.md rule "(for privileged actions)
  must_change_password false".
- `invite` has a cross-tenant takeover path: it looks the email up in ALL auth users
  (`listUsers` first page, `perPage: 1000`) and, if found, upserts the members row with the
  inviter's `company_id`, and if the inviter typed a password, calls `updateUserById` on that
  user. An owner of company B inviting the email of a member of company A — or of platform staff —
  moves that person into B (staff lose staff status) and, with a typed password, resets their
  password to one B's owner knows. `invite/route.ts:237-283`.
- `invite` checks a chosen password with `length < 8` but the message says `PASSWORD_MIN` (10).
- `companies` POST has its OWN `generatePassword` (node `randomInt`, 56-glyph alphabet) and its own
  `PASSWORD_MIN = 10 / MAX = 72`, separate from `lib/password.ts`; the UI always sends a password
  it generated in the browser, so the server generator is a fallback only.
- `PATCH companies/[id]` changes only keys PRESENT in the body; `slug` is permanent (409 if it
  differs); `suspended_at`/`deleted_at` move only on a status TRANSITION; setting the limit mode
  clears the other mode's field; amount without period is refused.
- `DELETE companies/[id]` and the lifecycle cron purge clean only `site-plans`, `floor-plans`,
  `media`, `documents` (`ALL_BUCKETS`). The six v1 buckets still in storage are not touched.
- `act-as` deliberately allows LEAVING before the staff check — clearing the cookie only narrows.
- `owner-password` returns the password even on the 500 where the flag could not be re-armed, so
  the UI can still show it.
- `saas-leads` tolerates a missing `converted_company_id` column (PGRST204/42703) and retries
  without it — the column exists in the baseline now, so that branch is dead in practice.

## Entry points
Called by [platform-console](platform-console.md) components, `ChangePasswordForm`
([admin-shell](admin-shell.md)), `TeamManager`/`EnquiryList` ([admin-company](admin-company.md)),
and `ActingCompanyBar`. Flows: [company-provisioning](../flows/company-provisioning.md),
[act-as-company](../flows/act-as-company.md), [password-reset](../flows/password-reset.md).
