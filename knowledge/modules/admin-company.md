---
id: modules/admin-company
type: module
title: Company, team, enquiries and landmarks pages
summary: The company admin's account page, team/project-access manager, lead list and company-wide landmark editor.
pattern: old
files:
  - web/app/(admin)/admin/(dash)/company/
  - web/app/(admin)/admin/(dash)/team/
  - web/app/(admin)/admin/(dash)/enquiries/
  - web/app/(admin)/admin/(dash)/landmarks/
  - web/components/admin/CompanyForm.tsx
  - web/components/admin/TeamManager.tsx
  - web/components/admin/EnquiryList.tsx
  - web/components/admin/LandmarkManager.tsx
  - web/components/admin/LandmarkPicker.tsx
tables:
  - public.companies
  - public.company_subscriptions
  - public.members
  - public.projects
  - public.project_members
  - public.enquiries
  - public.landmarks
depends_on:
  - modules/admin-shell
  - modules/lib-auth
  - modules/lib-supabase
  - modules/api-admin
used_by:
  - flows/team-and-roles
  - flows/unit-enquiry
updated: 2026-11-23
---

# Company, team, enquiries, landmarks

All four pages are server components (`force-dynamic`) that call `requireMember()` and,
because a staff member's RLS sees every company, filter by the resolved `company.id`
whenever there is one.

## Key files
- `company/page.tsx` — unscoped staff get a pointer to `/admin/platform`. Otherwise reads
  `company_subscriptions` (RLS `subs_read`), `projects.kind`, active member count; shows
  status, project usage (per kind when `project_limit_mode = 'per_type'`), members vs
  `max_members`, expiry, contract amounts. `CompanyForm` (`canEdit = isStaff || is_owner`)
  updates `companies` name, legal_name, tagline, locality, area (RLS `companies_owner_write`).
- `team/page.tsx` + `TeamManager.tsx` — members of the company (staff: unfiltered when not
  scoped), projects, and ALL readable `project_members`. Per project, a role select per
  member: `upsert` / `delete` on `project_members` (RLS `project_members_admin_all` =
  `can_admin_project`, rank >= 3). Owners and staff show as fixed. Invite form
  (`canInvite = isStaff || is_owner`) POSTs `/api/admin/invite`.
- `enquiries/page.tsx` + `EnquiryList.tsx` — latest 300 enquiries (RLS
  `enquiries_member_read`: staff, or `can_read_project`, or company-wide when `project_id` is
  null). Delete goes through `DELETE /api/admin/enquiries/[id]` (service role) because there
  is no DELETE policy - a browser delete would "succeed" and change nothing.
- `landmarks/page.tsx` + `LandmarkManager.tsx` + `LandmarkPicker.tsx` — company-wide
  `landmarks` CRUD from the browser (RLS `landmarks_owner_all`: staff or owner;
  `canEdit = isStaff || is_owner`). Map centre = first located project, else Bengaluru.
  `LandmarkPicker` is a dumb MapLibre click-to-place map (dynamic import).

## Invariants and gotchas
- TeamManager's invite copy tells the inviter the new member should use "Forgot password"
  (`TeamManager.tsx:46`, `:77`). That page does not exist, and the component ignores the
  `password` the invite route returns once, so the temporary password is lost; the member
  needs a staff reset. See [team-and-roles](../flows/team-and-roles.md).
- The enquiry delete route only checks the caller is active and in the enquiry's company:
  any member, including a viewer without access to that project, can delete it
  (`app/api/admin/enquiries/[id]/route.ts:48`).
- Company page counts ALL projects, drafts included, against `max_projects`
  (`company/page.tsx:46`, `:96`), but the cap applies only to PUBLISHED projects
  (`enforce_project_limit`). It also hard-codes `{slug}.xploresft.com` and prints a
  `business@xploresft.com` contact.
- Role selects are shown to everyone; a member below rank 3 gets the raw RLS error.
- There is no member deactivate control here; `members.is_active` is handled on the platform
  console (`platform/MembersPanel.tsx`, `/api/admin/companies/[id]/members`), see
  [platform-console](platform-console.md).
