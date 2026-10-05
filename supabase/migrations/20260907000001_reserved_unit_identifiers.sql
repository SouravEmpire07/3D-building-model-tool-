-- A unit's public URL is /{project}/{identifier}. `plan`, `map` and
-- `documents` are STATIC sibling routes of that dynamic segment, and Next
-- always resolves a static route first — so a unit whose identifier composed
-- to one of those words would be permanently unreachable, with no error
-- anywhere to explain why.
--
-- `identifier` is composed by a trigger from `projects.identifier_pattern` and
-- the free-text `units.number`, so there are several ways to arrive at the bad
-- value (typing it as a number, a pattern with no tokens, the polygon editor's
-- name-a-new-unit form). Guarding the composed value covers all of them at
-- once, which client-side validation cannot.
--
-- Keep in sync with RESERVED_UNIT_SLUGS in web/lib/tenant.ts.

alter table public.units
  add constraint units_identifier_not_reserved
  check (lower(identifier) not in ('plan', 'map', 'documents'));

comment on constraint units_identifier_not_reserved on public.units is
  'Identifiers that would be shadowed by the static /{project}/plan|map|documents routes.';
