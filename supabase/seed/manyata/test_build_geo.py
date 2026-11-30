"""Tests for build_geo.py (Manyata's map position).

Run:  python -I -B supabase/seed/manyata/test_build_geo.py
(-B: no __pycache__ next to the seed files.)
"""
import csv
import importlib.util
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
CHECKS = os.path.join(HERE, '..', '..', 'tests', 'office_map_position_checks.sql')

_spec = importlib.util.spec_from_file_location('build_geo', os.path.join(HERE, 'build_geo.py'))
bg = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bg)
br = bg.br          # build_roads, as build_geo loaded it
bs = br.bs          # build_seed


def test_box_inverts_the_seed_projection():
    """The north-up box maps every site metre back to the OpenStreetMap point it was built from."""
    c = bg.corners()
    dx, dy, w, h = br.site_frame()
    osm = bs.load_osm()
    checked = 0
    for r in csv.DictReader(open(os.path.join(HERE, 'buildings.csv'), encoding='utf-8')):
        el = bs.find(osm, r['osm_name'], r['osm_ref'])
        if el is None:
            continue
        pts, _ = bs.outline_of(el)
        lat, lon = pts[0]
        x, y = bs.to_metres([pts[0]])[0]
        x, y = x + dx, y + dy
        lon_back = c['west'] + x / w * (c['east'] - c['west'])
        lat_back = c['north'] - y / h * (c['north'] - c['south'])
        assert abs(lon_back - lon) < 1e-9 and abs(lat_back - lat) < 1e-9, (r['code'], lon_back - lon, lat_back - lat)
        checked += 1
        if checked == 5:
            break
    assert checked == 5, checked


def test_corners_are_near_the_park():
    c = bg.corners()
    for k, v in {'west': 77.61601, 'east': 77.62444, 'north': 13.05355, 'south': 13.04107}.items():
        assert abs(c[k] - v) < 1e-5, (k, c[k])


def test_update_targets_manyata_only():
    sql = bg.update_sql(bg.corners())
    assert "slug = 'manyata-tech-park'" in sql, sql
    assert 'site_plan_width = 914' in sql and 'site_plan_height = 1379' in sql, sql
    assert len(re.findall(r'^\s*update\s', sql, re.I | re.M)) == 1, sql


def test_check_file_matches():
    """The live check pins the same corners this script computes (regenerate both together)."""
    sql = open(CHECKS, encoding='utf-8').read()
    c = bg.corners()
    for k in ('west', 'east', 'south', 'north'):
        m = re.search(r'\bv_%s\s+constant\s+numeric\s*:=\s*([0-9.]+)' % k, sql)
        assert m, k
        assert abs(float(m.group(1)) - c[k]) < 1e-12, (k, m.group(1), c[k])


if __name__ == '__main__':
    tests = [v for k, v in sorted(globals().items()) if k.startswith('test_') and callable(v)]
    failed = 0
    for t in tests:
        try:
            t()
            print('ok  ', t.__name__)
        except AssertionError as e:
            failed += 1
            print('FAIL', t.__name__, '-', e)
    print(f'{len(tests) - failed}/{len(tests)} passed')
    raise SystemExit(1 if failed else 0)
