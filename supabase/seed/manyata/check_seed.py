"""Checks the generated Manyata seed keeps its promises (run: python -I check_seed.py).

Phase 4:
- every tower gets its code (unit names are CODE-FFNN; without it no unit can be added);
- every unit's area is marked typed (the owner's floor-plate figures must never be
  replaced by drawn areas on a later scale or outline change).

Modelled unit split (docs/superpowers/specs/2026-11-24-manyata-unit-split.md), checked
against BOTH the seed's payload and split_expected.json, without importing build_seed:
- every target tower's part count follows the floor-plate thresholds;
- per floor, part areas sum to the whole-floor area, capacities to the floor capacity,
  and each client's lease seats to the original lease's seats;
- no part polygon has < 3 vertices, and part polygon areas sum to the whole floor
  polygon's area within 0.5%;
- the seed payload and the expected file carry the same names, polygons, areas,
  capacities, lease seats, statuses and unit types.
"""
import csv, json, os, re, sys
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP
from fractions import Fraction

here = os.path.dirname(os.path.abspath(__file__))
sql = open(os.path.join(here, '..', 'office_demo_manyata.sql'), encoding='utf-8').read()
problems = []
if not re.search(r"insert into public\.office_buildings \([^)]*\bcode\b", sql):
    problems.append('office_buildings insert does not write code')
if not re.search(r"insert into public\.office_units \([^)]*\barea_is_typed\b", sql):
    problems.append('office_units insert does not write area_is_typed')
rows = list(csv.DictReader(open(os.path.join(here, 'buildings.csv'), encoding='utf-8')))
codes = [r['code'] for r in rows]
bad = [c for c in codes if not re.fullmatch(r'[A-Za-z0-9]{1,8}', c)]
if bad:
    problems.append(f'codes not 1-8 letters/digits: {bad}')
if len({c.upper() for c in codes}) != len(codes):
    problems.append('duplicate tower codes')
if not re.search(r'modelled split by floor-plate size, not a survey', sql, re.I):
    problems.append('seed header does not label the modelled unit split')

# ── the modelled split ──────────────────────────────────────────────────────

STATUS = {'a': 'available', 'r': 'reserved', 'o': 'occupied', 'n': 'notice', 'b': 'blocked'}


def half_up(q, places=0):
    """Round a Fraction half away from zero (all values here are >= 0)."""
    d = Decimal(q.numerator) / Decimal(q.denominator) if isinstance(q, Fraction) else Decimal(str(q))
    return d.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def area(p):
    s = Fraction(0)
    for i in range(len(p)):
        (ax, ay), (bx, by) = p[i], p[(i + 1) % len(p)]
        s += Fraction(str(ax)) * Fraction(str(by)) - Fraction(str(bx)) * Fraction(str(ay))
    return abs(s) / 2


def floor_polygon(t):
    """The whole-floor unit polygon exactly as the seed's SQL computes it (numeric, half up)."""
    fp = [[Fraction(str(x)), Fraction(str(y))] for x, y in t['fp']]
    x0, x1 = min(p[0] for p in fp), max(p[0] for p in fp)
    y0, y1 = min(p[1] for p in fp), max(p[1] for p in fp)
    return [[float(half_up((x - x0) * t['pw'] / (x1 - x0), 1)), float(half_up((y - y0) * t['ph'] / (y1 - y0), 1))]
            for x, y in fp]


def parts_for(plate):
    return 1 if plate <= 40000 else 2 if plate <= 60000 else 3


m = re.search(r"j\s+jsonb := '(.*?)';\n", sql, re.S)
expected_path = os.path.join(here, 'split_expected.json')
if not m:
    problems.append('payload not found in the seed')
elif not os.path.exists(expected_path):
    problems.append('split_expected.json missing')
else:
    payload = json.loads(m.group(1).replace("''", "'"))
    exp = json.load(open(expected_path, encoding='utf-8'))
    towers = {t['c']: t for t in payload['towers']}
    targets = [r for r in rows if r['kind'] == 'tower' and not r['split'] and r['code'] in towers]
    target_codes = {r['code'] for r in targets}
    if exp.get('towers') != len(targets) or len(targets) != 27:
        problems.append(f"expected towers {exp.get('towers')} / seed target towers {len(targets)}, want 27")
    if not str(exp.get('rule', '')).startswith('manyata-unit-split v1'):
        problems.append('expected file rule tag missing')
    numbers = [u['number'] for u in exp['units']]
    if numbers != sorted(numbers) or len(set(numbers)) != len(numbers):
        problems.append('expected units not sorted by number / duplicated')
    for u in exp['units']:
        if u['leases'] != sorted(u['leases'], key=lambda l: (l['client_name'], l['seats'])):
            problems.append(f"{u['number']}: leases not sorted")
    if {u['code'] for u in exp['units']} != target_codes:
        problems.append('expected file towers differ from the target towers')

    seed_units = defaultdict(list)            # (code, level) -> payload unit rows
    for su in payload['units']:
        if su[0] in target_codes:
            seed_units[(su[0], su[1])].append(su)
    exp_floors = defaultdict(list)
    for u in exp['units']:
        exp_floors[(u['code'], u['level'])].append(u)

    for r in targets:
        t = towers[r['code']]
        plate = int(r['floor_plate_sqft'] or 0)
        n = parts_for(plate)
        whole_area = plate                                   # the seed's whole-floor area
        whole_cap = max(1, int(half_up(Fraction(whole_area, 100))))
        fpoly = floor_polygon(t)
        farea = area(fpoly)
        pc = t.get('pc')
        if n > 1 and (not pc or len(pc) != n):
            problems.append(f"{r['code']}: seed has {len(pc) if pc else 0} pieces, plate {plate} wants {n}")
        if n == 1 and pc:
            problems.append(f"{r['code']}: n = 1 tower carries pieces")
        for level in range(t['l']):
            parts = sorted(exp_floors.get((r['code'], level), []), key=lambda u: u['part'])
            seeds = sorted(seed_units.get((r['code'], level), []), key=lambda s: s[2])
            tag = f"{r['code']} L{level}"
            if [u['part'] for u in parts] != list(range(1, n + 1)) or any(u['parts'] != n for u in parts):
                problems.append(f'{tag}: expected parts {[u["part"] for u in parts]}, want 1..{n}')
                continue
            if [s[2] for s in seeds] != list(range(1, n + 1)):
                problems.append(f'{tag}: seed parts {[s[2] for s in seeds]}, want 1..{n}')
                continue
            for u in parts:
                want = f"{r['code']}-{level:02d}{u['part']:02d}"
                if u['number'] != want:
                    problems.append(f"{tag}: number {u['number']}, want {want}")
                if u['unit_type'] != ('part_floor' if n > 1 else 'whole_floor'):
                    problems.append(f"{tag}: unit_type {u['unit_type']} with {n} parts")
                if len(u['polygon']) < 3:
                    problems.append(f"{u['number']}: polygon has {len(u['polygon'])} vertices")
            # totals equal the whole-floor unit's values before the split
            if sum(u['area_sqft'] for u in parts) != whole_area:
                problems.append(f'{tag}: areas sum {sum(u["area_sqft"] for u in parts)} != {whole_area}')
            if sum(u['seat_capacity'] for u in parts) != whole_cap:
                problems.append(f'{tag}: capacities sum {sum(u["seat_capacity"] for u in parts)} != {whole_cap}')
            pa = sum(area(u['polygon']) for u in parts)
            if abs(pa - farea) > farea * Fraction(5, 1000):
                problems.append(f'{tag}: part polygons {float(pa):.1f} vs floor {float(farea):.1f} px2')
            if n == 1 and parts[0]['polygon'] != fpoly:
                problems.append(f'{tag}: n = 1 polygon differs from the whole floor')
            # leases: the floor's one lease (if any) is split across the parts by seats
            s1 = seeds[0]
            ci = s1[7]
            want_leases = {t['cl'][ci]: whole_cap} if ci >= 0 else {}
            got = defaultdict(int)
            for u in parts:
                if {l['client_name'] for l in u['leases']} != set(want_leases):
                    problems.append(f"{u['number']}: clients {[l['client_name'] for l in u['leases']]}")
                for l in u['leases']:
                    got[l['client_name']] += l['seats']
                if any(l['seats'] > u['seat_capacity'] for l in u['leases']):
                    problems.append(f"{u['number']}: lease seats above capacity")
            if dict(got) != want_leases:
                problems.append(f'{tag}: lease seats {dict(got)} != {want_leases}')
            # the seed payload says the same thing as the expected file
            for u, s in zip(parts, seeds):
                if s[3:] != s1[3:] and n > 1:
                    problems.append(f"{u['number']}: seed fields differ from part 1")
                if STATUS[s[3]] != u['office_status']:
                    problems.append(f"{u['number']}: status {u['office_status']} vs seed {STATUS[s[3]]}")
                k = u['part'] - 1
                s_poly = pc[k] if pc else fpoly
                s_area = t['ar'][k] if pc else whole_area
                s_cap = t['se'][k] if pc else whole_cap
                s_ls = t['ls'][k] if pc else whole_cap
                if s_poly != u['polygon']:
                    problems.append(f"{u['number']}: seed polygon differs from expected")
                if (s_area, s_cap) != (u['area_sqft'], u['seat_capacity']):
                    problems.append(f"{u['number']}: seed area/capacity {(s_area, s_cap)} vs expected")
                if ci >= 0 and [l['seats'] for l in u['leases']] != [s_ls]:
                    problems.append(f"{u['number']}: seed lease seats {s_ls} vs expected")
        extra = [k for k in exp_floors if k[0] == r['code'] and not 0 <= k[1] < t['l']]
        if extra:
            problems.append(f"{r['code']}: expected file has floors outside the tower: {extra}")
    if pc_bad := [c for c, t in towers.items() if t.get('pc') and any(len(p) < 3 for p in t['pc'])]:
        problems.append(f'pieces with < 3 vertices: {pc_bad}')

print('\n'.join(problems) or 'seed ok')
sys.exit(1 if problems else 0)
