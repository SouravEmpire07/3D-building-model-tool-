-- Office 3D landscaping (27 Nov 2026): road centre lines for the 3D view.
-- Design: docs/superpowers/specs/2026-11-27-office-3d-landscaping-design.md (L6).
--
-- Shape: { "source": "osm", "roads": [ { "k": "main|street|service|path", "p": [[x, y], ...] } ] }
-- in SITE PIXELS (the same space as tower outlines), clipped to the site. Null = no road data:
-- the viewer draws one generated perimeter road instead. Not sensitive; it follows the row's
-- existing policies (anon reads only a published project of an active company).

alter table public.office_projects
  add column if not exists site_roads jsonb;

alter table public.office_projects
  drop constraint if exists office_projects_site_roads_object;
alter table public.office_projects
  add constraint office_projects_site_roads_object
  check (site_roads is null or jsonb_typeof(site_roads) = 'object');

comment on column public.office_projects.site_roads is
  'Road centre lines for the 3D view, site pixels: {source, roads:[{k, p}]}. Null = generated perimeter road.';
