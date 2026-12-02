---
id: flows/team-and-roles
type: flow
title: Team, invites and project roles
summary: How members are invited, how per-project roles live in project_members, how rank is computed in SQL (private.project_rank) and mirrored in lib/admin.ts, and what each rank may do.
files:
  - web/app/(admin)/admin/(dash)/team/page.tsx
  - web/components/admin/TeamManager.tsx
  - web/app/api/admin/invite/route.ts
  - web/lib/admin.ts
  - web/lib/limits.ts
tables:
  - public.members
  - public.project_members
  - public.projects
  - public.company_subscriptions
depends_on:
  - modules/admin-company
  - modules/lib-auth
  - modules/api-admin
  - modules/db-functions
updated: 2026-11-23
---

# Team, invites and project roles

## Model
- `members` (id = `auth.users.id`): `company_id` NULL = platform staff; `is_owner`;
  `is_active`; `must_change_password`.
- `project_members (project_id, member_id, role)`, role enum `viewer | editor | admin`.
  Owners and staff need no row.
- Rank, SQL `private.project_rank(p)` (SECURITY DEFINER, `auth.uid()`):
  4 = `is_staff()` or an active `is_owner` member of the project's company; else
  admin 3 / editor 2 / viewer 1 from `project_members`; else 0.
  `can_read_project` and `can_set_status` = rank >= 1, `can_write_project` >= 2,
  `can_admin_project` >= 3.
- Mirror, `lib/admin.ts` `projectRank(ctx, project)`: staff -> 4; `is_owner` and same company
  -> 4; else reads `project_members.role`. `CAN_WRITE_RANK = 2`. Used to hide UI only; RLS
  decides. Difference: SQL checks `is_active` inside the rank; the TS version relies on
  `requireMember()` having already required an active member.

## What each rank may do (by RLS)
- 1 viewer: read project and children; update `units` but only status (`units_guard_viewer`).
- 2 editor: write units, shapes, buildings, floors, blocks, phases, charges, documents,
  media; update `projects`.
- 3 admin: plus manage `project_members` for that project (`project_members_admin_all`).
- 4 owner/staff: plus insert/delete `projects`, write `members` of the company
  (`members_owner_manage`), `landmarks`, `companies` details.
- Company-wide reads regardless of grants: `members_company_read`, `phases_member_read`,
  `landmarks_member_read`, enquiries with no project.

## Invite
1. `TeamManager.invite` (shown when `isStaff || is_owner`) POSTs `/api/admin/invite`
   `{email, fullName, companyId}`.
2. Route: caller must be an active member and staff or owner. Company = caller's own
   (staff: body `companyId`). Looks the email up in `auth.admin.listUsers` (first 1000).
   If not already an active member of that company, `canAddMember()` (`lib/limits.ts`)
   refuses at `max_members` with 409.
   An existing member row with a DIFFERENT `company_id` (another company, or staff) → 409, nothing written.
3. New auth user: password = body `password` or `generatePassword()`, `email_confirm:true`.
   Existing auth user with no member row: password changed only if the body supplied one. Existing member
   of this company: only `is_active:true` (+ name) is updated; owner flag and password untouched.
4. Otherwise service-role `members.upsert({id, company_id, email, full_name, is_owner:false,
   is_active:true, must_change_password:true when a password was set})`. Trigger
   `members_enforce_limit` (`enforce_member_limit`) re-checks the seat cap under an advisory lock.
5. Returns `{ok, memberId, password}` - the password once; `TeamManager` shows it for hand-over.

## Grant / change / revoke a role
`TeamManager.setRole`: `project_members.upsert({project_id, member_id, role})` or `.delete()`
from the browser; RLS requires `can_admin_project(project_id)`. Members listed per project are
that company's members (plus staff rows, which non-staff cannot read). Owners/staff are shown
as fixed.

## Known problems
- `TeamManager.tsx:46` and `:77` tell the inviter the new member should use "Forgot
  password"; there is no such page, and the component never shows the returned `password`.
  The invitee cannot sign in until staff reset the password.
- The invite route does not refuse an email that already belongs to ANOTHER company's member
  or to staff: the upsert moves that member row into the caller's company (dropping owner
  status), and if the body carries `password` the route sets that account's password
  (`invite/route.ts:76`, `:100`, `:104`). The UI never sends `password`, but the API accepts it.
- Role selects render for everyone; non-admins get a raw RLS error.
- `team/page.tsx` reads `project_members` unfiltered (staff therefore load every tenant's
  grants); only rows matching listed projects are used.
