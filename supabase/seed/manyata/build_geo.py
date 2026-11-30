"""Manyata's map position: the north-up box (`projects.geo_bounds`) of its site frame.

build_seed.py built the site frame from OpenStreetMap outlines (x east, y south, 1 m = 1 px):
    x = (lon - LON0) * 111320 * cos(LAT0) + dx        y = -(lat - LAT0) * 110540 + dy
That inverse is linear in each axis, so a north-up box over the whole frame (0..w by 0..h px) reproduces it exactly,
and `lib/geo.ts siteToLngLat` (linear in the box) puts every outline back on its real building.

Run:  python -I -B supabase/seed/manyata/build_geo.py
Writes supabase/seed/office_demo_manyata_geo.sql (one update) and prints the corners. The live check
supabase/tests/office_map_position_checks.sql pins the same numbers; test_build_geo.py keeps the two in step.
"""
import importlib.util
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'office_demo_manyata_geo.sql')

_spec = importlib.util.spec_from_file_location('build_roads', os.path.join(HERE, 'build_roads.py'))
br = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(br)
bs = br.bs


def corners():
    """West/east longitude and north/south latitude of the frame's edges."""
    dx, dy, w, h = br.site_frame()
    k = math.cos(math.radians(bs.LAT0))

    def lon(x):
        return bs.LON0 + (x - dx) / (111320 * k)

    def lat(y):
        return bs.LAT0 - (y - dy) / 110540

    return {'west': lon(0), 'east': lon(w), 'north': lat(0), 'south': lat(h)}


def update_sql(c):
    """One update for Manyata only, and only while its frame is still the seeded size."""
    _, _, w, h = br.site_frame()
    return (
        "-- Manyata Tech Park's map position (projects.geo_bounds): the north-up box of its site frame.\n"
        "-- Generated from the seed's OpenStreetMap frame; regenerate with\n"
        "--   python -I -B supabase/seed/manyata/build_geo.py\n"
        "-- Checks: supabase/tests/office_map_position_checks.sql\n"
        "update public.projects\n"
        f"   set geo_bounds = jsonb_build_object('west', {c['west']!r}, 'east', {c['east']!r},\n"
        f"                                       'south', {c['south']!r}, 'north', {c['north']!r})\n"
        " where slug = 'manyata-tech-park' and kind = 'managed_office'\n"
        f"   and site_plan_width = {w} and site_plan_height = {h};\n"
    )


def main():
    c = corners()
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(update_sql(c))
    for k in ('west', 'east', 'south', 'north'):
        print(f'{k:5s} {c[k]:.12f}')
    print('wrote', os.path.normpath(OUT))


if __name__ == '__main__':
    main()
