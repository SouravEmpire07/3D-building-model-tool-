---
id: flows/password-reset
type: flow
title: Owner password reset and forced change
summary: The only recovery path — staff reset the oldest active owner's password and read it out; must_change_password then pins the owner to /admin/change-password until they set their own.
files: [web/app/api/admin/companies/[id]/owner-password/route.ts, web/app/api/admin/change-password/route.ts, web/components/admin/platform/OwnerPanel.tsx, web/app/(admin)/admin/change-password/, web/lib/password.ts, web/proxy.ts]
tables: [public.members]
depends_on: [modules/api-admin, modules/lib-auth, modules/proxy-and-tenancy, modules/platform-console, modules/admin-shell]
updated: 2026-11-23
---

# Owner password reset and forced change

No email exists in the product, so there is no self-service reset and no `/admin/forgot-password`.

## A. Staff reset
1. **UI.** `/admin/platform/companies/{id}` → Owner section, `OwnerPanel.tsx`. It names
   `owners[0]`: active owners sorted by `created_at` ascending — the same row the route picks.
   Confirm → `POST /api/admin/companies/{id}/owner-password` (body `{}`).
2. **Caller check** (`owner-password/route.ts`, session client): `getUser()` → 401; own row
   `is_active && company_id === null` → else 403; own `must_change_password` must be false → else
   403 "Change your own password first" (the only admin route that checks this).
3. **Target** (service role): `members` where `company_id = id`, `is_owner`, `is_active`, oldest
   first, limit 1. None → 404 ("Add one from Members first").
4. **Set** `generatePassword()` (`lib/password.ts`, WebCrypto, no ambiguous glyphs, `XXXX-XXXX-
   XXXX-XXXX`) via `auth.admin.updateUserById(owner.id, {password})`.
5. **Arm** `members.must_change_password = true` for the owner. If that update fails the route
   returns 500 WITH the password so the operator is not left with an unknown password.
6. **Response** `{password, email}` once; `OwnerPanel` shows it with a copy button, then
   `router.refresh()`. Never logged, never stored.

## B. Forced change at next sign-in
7. Owner signs in (`/admin/login`, `signInWithPassword` on the browser client).
8. **Proxy gate** (`guardAdmin`): active member with `must_change_password` → every `/admin/*`
   request except `/admin/change-password` redirects there. Checked before host matching and
   every other redirect. The `(dash)` and `(platform)` layouts repeat the check.
9. **Page** `app/(admin)/admin/change-password/page.tsx` (outside both shells) loads the member and
   renders `ChangePasswordForm` (`forced` flag). Form posts `{currentPassword, newPassword}`.
10. **`POST /api/admin/change-password`**: session user with an email → own row `is_active` →
    `passwordProblem(new)` (≥10, ≤200) and new ≠ current → verifies the CURRENT password with a
    throwaway non-persisting anon client (`signInWithPassword`; deliberately no `signOut`, whose
    global scope would revoke the caller's own session) → service role
    `updateUserById(user.id, {password})` → THEN `members.must_change_password = false`.
11. Form pushes `/admin`; proxy now resolves it to `/admin/projects` (or `/admin/platform`).

## Failure cases and gotchas
- Order in step 10 is deliberate: if clearing the flag fails, the member is merely asked again;
  never left with a third-party-known password and no flag.
- Gap: `members_owner_manage` (RLS, `is_owner_of(company_id)`, all commands) lets an OWNER update
  their own `members` row from the browser — including `must_change_password = false` — without
  this route. The "only one server-side step clears the flag" guarantee holds for non-owners only.
- Non-owner members are reset differently: a company owner (or staff) re-invites them with a typed
  password via `/api/admin/invite`, which also arms the flag.
- Losing the response means running the reset again.
