"""Builds supabase/seed/office_demo_manyata_roads.sql — Manyata's real roads for
the 3D view (design: docs/superpowers/specs/2026-11-27-office-3d-landscaping-design.md).

Input (this folder):
  osm_roads.json   OpenStreetMap ways with a `highway` tag that touch the site
                   (© OpenStreetMap contributors, ODbL)

The roads go through the SAME projection and offset as the building outlines in
build_seed.py, so they land in the same site pixels (1 px = 1 m here).

Run:   python -I supabase/seed/manyata/build_roads.py
Trim:  python -I supabase/seed/manyata/build_roads.py --trim <raw-overpass.json>
       (rewrites osm_roads.json from a fresh Overpass response:
        way["highway"](13.0380,77.6100,13.0580,77.6300); out geom tags;)
"""
import csv
import importlib.util
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'office_demo_manyata_roads.sql')
ROADS = os.path.join(HERE, 'osm_roads.json')
CREDIT = '© OpenStreetMap contributors, ODbL — https://www.openstreetmap.org/copyright'

KIND = {
    'trunk': 'main', 'trunk_link': 'main', 'primary': 'main', 'primary_link': 'main',
    'secondary': 'main', 'secondary_link': 'main', 'tertiary': 'main', 'tertiary_link': 'main',
    'residential': 'street', 'unclassified': 'street', 'living_street': 'street',
    'service': 'service',
    'footway': 'path', 'path': 'path', 'pedestrian': 'path', 'steps': 'path',
}
SIMPLIFY_M = 1.0
MIN_LEN_M = {'main': 4, 'street': 4, 'service': 8, 'path': 12}   # drop stubs that only add noise

_spec = importlib.util.spec_from_file_location('build_seed', os.path.join(HERE, 'build_seed.py'))
bs = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bs)


def site_frame():
    """Offset and size of the site, computed exactly as build_seed.main() does."""
    osm = bs.load_osm()
    rows = list(csv.DictReader(open(os.path.join(HERE, 'buildings.csv'), encoding='utf-8')))
    rings = []
    for r in rows:
        el = bs.find(osm, r['osm_name'], r['osm_ref'])
        if el is None:
            continue
        pts, _ = bs.outline_of(el)
        rings.append(bs.to_metres(pts))
    allx = [x for ring in rings for x, _ in ring]
    ally = [y for ring in rings for _, y in ring]
    dx, dy = bs.MARGIN_M - min(allx), bs.MARGIN_M - min(ally)
    w = math.ceil(max(allx) + dx + bs.MARGIN_M)
    h = math.ceil(max(ally) + dy + bs.MARGIN_M)
    return dx, dy, w, h


def excluded(tags):
    return tags.get('tunnel') == 'yes' or str(tags.get('layer', '0')).startswith('-') or tags.get('highway') not in KIND


def clip_segment(a, b, w, h):
    """Liang–Barsky: the part of a→b inside [0, w] × [0, h], or None."""
    t0, t1 = 0.0, 1.0
    dx, dy = b[0] - a[0], b[1] - a[1]
    for p, q in ((-dx, a[0]), (dx, w - a[0]), (-dy, a[1]), (dy, h - a[1])):
        if p == 0:
            if q < 0:
                return None
            continue
        t = q / p
        if p < 0:
            if t > t1:
                return None
            t0 = max(t0, t)
        else:
            if t < t0:
                return None
            t1 = min(t1, t)
    return [a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]


def clip_line(line, w, h):
    """A polyline cut to the site rectangle; it may leave and re-enter, giving several pieces."""
    pieces, cur = [], []
    for a, b in zip(line, line[1:]):
        c = clip_segment(a, b, w, h)
        if c is None:
            if len(cur) > 1:
                pieces.append(cur)
            cur = []
            continue
        p, q = c
        if not cur or math.hypot(cur[-1][0] - p[0], cur[-1][1] - p[1]) > 1e-6:
            if len(cur) > 1:
                pieces.append(cur)
            cur = [p]
        cur.append(q)
    if len(cur) > 1:
        pieces.append(cur)
    return pieces


def closed(line):
    return len(line) > 2 and math.hypot(line[0][0] - line[-1][0], line[0][1] - line[-1][1]) < 1e-9


def simplify(line, tol):
    """Douglas–Peucker. A closed line (a roundabout, a loop road) has no chord to measure from — every
    distance to the zero-length a→a line is 0 and it would collapse to [a, a] — so it is split at the
    vertex farthest from its start and each half is simplified on its own."""
    if len(line) < 3:
        return line
    if closed(line):
        far = max(range(1, len(line) - 1), key=lambda i: math.hypot(line[i][0] - line[0][0], line[i][1] - line[0][1]))
        return simplify(line[:far + 1], tol)[:-1] + simplify(line[far:], tol)
    a, b = line[0], line[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = math.hypot(dx, dy) or 1e-12
    best, at = 0.0, 0
    for i in range(1, len(line) - 1):
        d = abs(dy * (line[i][0] - a[0]) - dx * (line[i][1] - a[1])) / n
        if d > best:
            best, at = d, i
    if best <= tol:
        return [a, b]
    return simplify(line[:at + 1], tol)[:-1] + simplify(line[at:], tol)


def length(line):
    return sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(line, line[1:]))


def trim(raw_path):
    dx, dy, w, h = site_frame()
    data = json.load(open(raw_path, encoding='utf-8'))
    keep = []
    for el in data['elements']:
        if el.get('type') != 'way' or not el.get('geometry'):
            continue
        tags = el.get('tags', {})
        line = [[x + dx, y + dy] for x, y in bs.to_metres([(g['lat'], g['lon']) for g in el['geometry']])]
        if not clip_line(line, w, h):
            continue
        keep.append({
            'type': 'way', 'id': el['id'],
            'tags': {k: tags[k] for k in ('highway', 'tunnel', 'layer', 'name') if k in tags},
            'geometry': [{'lat': g['lat'], 'lon': g['lon']} for g in el['geometry']],
        })
    out = {'credit': CREDIT, 'osm_base': data.get('osm3s', {}).get('timestamp_osm_base'), 'elements': keep}
    json.dump(out, open(ROADS, 'w', encoding='utf-8', newline='\n'), separators=(',', ':'))
    print('osm_roads.json:', len(keep), 'ways,', os.path.getsize(ROADS), 'bytes')


def main():
    dx, dy, w, h = site_frame()
    assert (w, h) == (914, 1379), f'site frame changed: {w} x {h}; the roads would not line up with the seeded buildings'
    data = json.load(open(ROADS, encoding='utf-8'))
    roads, counts, metres = [], {}, {}
    for el in data['elements']:
        tags = el.get('tags', {})
        if excluded(tags):
            continue
        kind = KIND[tags['highway']]
        line = [[x + dx, y + dy] for x, y in bs.to_metres([(g['lat'], g['lon']) for g in el['geometry']])]
        for piece in clip_line(line, w, h):
            raw_len = length(piece)
            piece = simplify(piece, SIMPLIFY_M)
            if length(piece) < MIN_LEN_M[kind]:
                # Simplifying may straighten a line, never erase one: a loop long enough to keep must survive.
                assert raw_len < MIN_LEN_M[kind], f'way {el.get("id")} ({kind}, {raw_len:.0f} m) collapsed when simplified'
                continue
            # Whole site pixels (1 px = 1 m here): ample for roads 2–9 m wide, and it keeps the payload small.
            pts = [[int(round(x)), int(round(y))] for x, y in piece]
            pts = [q for i, q in enumerate(pts) if i == 0 or q != pts[i - 1]]
            if len(pts) < 2:
                continue
            roads.append({'k': kind, 'p': pts})
            counts[kind] = counts.get(kind, 0) + 1
            metres[kind] = metres.get(kind, 0) + length(piece)
    order = {'main': 0, 'street': 1, 'service': 2, 'path': 3}
    roads.sort(key=lambda r: (order[r['k']], r['p'][0][0], r['p'][0][1]))
    payload = json.dumps({'source': 'osm', 'roads': roads}, separators=(',', ':'))
    assert "'" not in payload and '$roads$' not in payload
    sql = f"""-- Manyata Tech Park demo: real roads for the 3D view.
-- Generated by supabase/seed/manyata/build_roads.py — do not edit by hand.
-- Source: OpenStreetMap ({CREDIT}).
-- Safe to re-run: it only sets office_projects.site_roads for this one project.
-- Run it AFTER supabase/seed/office_demo_manyata.sql: that seed deletes and recreates the project,
-- which drops these roads.
update public.office_projects op
   set site_roads = $roads${payload}$roads$::jsonb
  from public.projects p
  join public.companies c on c.id = p.company_id
 where op.project_id = p.id and c.slug = 'office-demo' and p.slug = 'manyata-tech-park';
"""
    open(OUT, 'w', encoding='utf-8', newline='\n').write(sql)
    total = sum(counts.values())
    print('roads:', total, {k: (counts[k], round(metres[k])) for k in sorted(counts, key=order.get)})
    print('points:', sum(len(r['p']) for r in roads), 'payload bytes:', len(payload))
    print('checksum: sum x', sum(q[0] for r in roads for q in r['p']), 'sum y', sum(q[1] for r in roads for q in r['p']))
    print("the database must show jsonb_array_length(site_roads->'roads') =", total)


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--trim':
        trim(sys.argv[2])
    else:
        main()
