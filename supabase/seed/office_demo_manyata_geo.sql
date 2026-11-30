-- Manyata Tech Park's map position (projects.geo_bounds): the north-up box of its site frame.
-- Generated from the seed's OpenStreetMap frame; regenerate with
--   python -I -B supabase/seed/manyata/build_geo.py
-- Checks: supabase/tests/office_map_position_checks.sql
update public.projects
   set geo_bounds = jsonb_build_object('west', 77.61600895220234, 'east', 77.6244371243787,
                                       'south', 13.041073437832459, 'north', 13.053548559960195)
 where slug = 'manyata-tech-park' and kind = 'managed_office'
   and site_plan_width = 914 and site_plan_height = 1379;
