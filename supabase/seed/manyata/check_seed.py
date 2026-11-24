"""Checks the generated Manyata seed keeps Phase 4's promises (run: python -I check_seed.py).

- every tower gets its code (unit names are CODE-FFNN; without it no unit can be added);
- every unit's area is marked typed (the owner's floor-plate figures must never be
  replaced by drawn areas on a later scale or outline change).
"""
import csv, os, re, sys

here = os.path.dirname(os.path.abspath(__file__))
sql = open(os.path.join(here, '..', 'office_demo_manyata.sql'), encoding='utf-8').read()
problems = []
if not re.search(r"insert into public\.office_buildings \([^)]*\bcode\b", sql):
    problems.append('office_buildings insert does not write code')
if not re.search(r"insert into public\.office_units \([^)]*\barea_is_typed\b", sql):
    problems.append('office_units insert does not write area_is_typed')
codes = [r['code'] for r in csv.DictReader(open(os.path.join(here, 'buildings.csv'), encoding='utf-8'))]
bad = [c for c in codes if not re.fullmatch(r'[A-Za-z0-9]{1,8}', c)]
if bad:
    problems.append(f'codes not 1-8 letters/digits: {bad}')
if len({c.upper() for c in codes}) != len(codes):
    problems.append('duplicate tower codes')
print('\n'.join(problems) or 'seed ok')
sys.exit(1 if problems else 0)
