"""Manyata modelled unit split: compare result files and generate live-database checks.

Spec (binding): docs/superpowers/specs/2026-11-24-manyata-unit-split.md

Commands (run with `python -I`, PYTHONIOENCODING=utf-8):

  compare_split.py diff A.json B.json
      A = agent A's split_expected.json, B = another file in the same format (e.g. agent B's
      split_live_result.json). Prints every difference; exit 1 if any exact field differs or a
      tolerance is exceeded, else prints "split files agree" (exit 0). Bad input: exit 2.

  compare_split.py precheck split_expected.json  > supabase/tests/manyata_split_precheck.sql
      DO block for the LIVE database BEFORE the split (the whole-floor units match the file's
      per-floor totals). Always raises: 'SPLIT PRECHECK OK: ...' or 'CHECK FAILED: ...'.

  compare_split.py postcheck split_expected.json > supabase/tests/manyata_split_postcheck.sql
      DO block for the LIVE database AFTER the split. Always raises:
      'SPLIT POSTCHECK OK: ...' or 'CHECK FAILED: ...'.

  compare_split.py selftest
      Runs the comparer against the synthetic fixtures in test_fixtures/.

Option `--no-rule-check` (precheck/postcheck/diff) skips the cross-check of each tower's part
count against buildings.csv (only for test fixtures that are not a real split).

Tolerances (spec, "Comparison tolerances"): polygon vertices +-0.25 px (same count and order);
per-part area_sqft, seat_capacity and lease seats +-1. Exact: unit names and part counts, status,
unit type, typed flag (when present), client names per unit, and every per-floor TOTAL (area,
capacity, seats per client).
"""
import csv
import json
import os
import sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
CSV_PATH = os.path.join(HERE, 'buildings.csv')
FIXTURES = os.path.join(HERE, 'test_fixtures')

POLY_TOL = 0.25
INT_TOL = 1
EPS = 1e-9

# Live baselines captured 24 Nov 2026 with read-only queries (see BASELINE_SQL in postcheck):
# towers the split must not touch. Values are text, exactly as the live expressions print them.
BASELINES = {
    'C4': {'floors': '7', 'units': '14', 'area': '385000', 'cap': '3850', 'leases': '10', 'seats': '2750',
           'units_md5': '5e1a24959c1cd557c6e90812722e0c3d', 'shapes_md5': '8e711e3a8d32f3102f984841b592fbae',
           'leases_md5': 'bb58f1a3b2f03a1d819838080c4a499c'},
    'D4': {'floors': '11', 'units': '33', 'area': '528000', 'cap': '5280', 'leases': '25', 'seats': '4120',
           'units_md5': '51371753baa701e61faeb9d3755d3e61', 'shapes_md5': '30505b71b969de6441c730e12879c07c',
           'leases_md5': 'f154eb57287bcdfb103faf336fdc5834'},
    'G3': {'floors': '11', 'units': '22', 'area': '770000', 'cap': '7700', 'leases': '18', 'seats': '6404',
           'units_md5': '02925e5943e1fd02c2ee1ee7de21223c', 'shapes_md5': '18d07fcbbf983d37908583112f399351',
           'leases_md5': '27283b2a3610e61418b850d4ac605101'},
    'L6': {'floors': '11', 'units': '22', 'area': '425656', 'cap': '4257', 'leases': '18', 'seats': '3396',
           'units_md5': '5e6ac774f697acacbb7276c3c50e1977', 'shapes_md5': 'ee56f9730f7ea8884fb59a71f3c1f155',
           'leases_md5': 'b70adebbd0335659514e3f13fd12d8d7'},
    'HIL': {'floors': '10', 'units': '0', 'area': '0', 'cap': '0', 'leases': '0', 'seats': '0',
            'units_md5': '', 'shapes_md5': '', 'leases_md5': ''},
    'HGI': {'floors': '8', 'units': '0', 'area': '0', 'cap': '0', 'leases': '0', 'seats': '0',
            'units_md5': '', 'shapes_md5': '', 'leases_md5': ''},
    'CC': {'floors': '2', 'units': '0', 'area': '0', 'cap': '0', 'leases': '0', 'seats': '0',
           'units_md5': '', 'shapes_md5': '', 'leases_md5': ''},
}
TARGET_TOWERS = 27
TARGET_UNITS_BEFORE = 287
TARGET_LEASES_BEFORE = 265
PROJECT_LEASES_BEFORE = 336


class BadInput(Exception):
    pass


# ── loading and validation ─────────────────────────────────────────────────────

def load(path):
    try:
        with open(path, encoding='utf-8') as fh:
            data = json.load(fh)
    except (OSError, ValueError) as exc:
        raise BadInput(f'{path}: cannot read JSON ({exc})')
    if not isinstance(data, dict) or not isinstance(data.get('units'), list):
        raise BadInput(f'{path}: expected an object with a "units" list')
    for i, u in enumerate(data['units']):
        if not isinstance(u, dict):
            raise BadInput(f'{path}: units[{i}] is not an object')
        for key in ('number', 'code', 'level', 'part', 'parts', 'polygon', 'office_status', 'unit_type', 'leases'):
            if key not in u:
                raise BadInput(f'{path}: units[{i}] ({u.get("number")}) has no "{key}"')
        for key in ('area_sqft', 'seat_capacity'):
            u.setdefault(key, None)
        poly = u['polygon']
        if (not isinstance(poly, list) or
                not all(isinstance(v, list) and len(v) == 2 and all(isinstance(c, (int, float)) for c in v) for v in poly)):
            raise BadInput(f'{path}: {u["number"]} polygon is not a list of [x, y]')
        if not isinstance(u['leases'], list) or not all(isinstance(l, dict) and 'client_name' in l for l in u['leases']):
            raise BadInput(f'{path}: {u["number"]} leases must be a list of {{client_name, seats}}')
        for l in u['leases']:
            l.setdefault('seats', None)
    return data


def csv_parts():
    """Rule 1: parts per floor for each target tower, from buildings.csv."""
    out = {}
    with open(CSV_PATH, encoding='utf-8', newline='') as fh:
        for row in csv.DictReader(fh):
            if row['kind'] != 'tower' or row['split'].strip():
                continue
            plate = float(row['floor_plate_sqft'] or 0)
            out[row['code']] = 1 if plate <= 40000 else (2 if plate <= 60000 else 3)
    return out


def floor_key(u):
    return (u['code'], u['level'])


def validate(data, rule_check=True):
    """Structural checks of one file against the spec. Returns (errors, warnings)."""
    errs, warns = [], []
    units = data['units']
    numbers = [u['number'] for u in units]
    dup = [n for n, c in Counter(numbers).items() if c > 1]
    if dup:
        errs.append(f'duplicate unit numbers: {", ".join(sorted(dup))}')
    if numbers != sorted(numbers):
        warns.append('units are not sorted by number')
    codes = sorted({u['code'] for u in units})
    if data.get('towers') != len(codes):
        errs.append(f'"towers" is {data.get("towers")} but the units name {len(codes)} towers')
    floors = defaultdict(list)
    for u in units:
        want = f'{u["code"]}-{u["level"]:02d}{u["part"]:02d}' if isinstance(u['level'], int) and isinstance(u['part'], int) else None
        if u['number'] != want:
            errs.append(f'{u["number"]}: name does not match code/level/part ({want})')
        if len(u['polygon']) < 3:
            errs.append(f'{u["number"]}: polygon has fewer than 3 vertices')
        names = [(l['client_name'], -1 if l['seats'] is None else l['seats']) for l in u['leases']]
        if names != sorted(names):
            warns.append(f'{u["number"]}: leases not sorted by client_name, seats')
        floors[floor_key(u)].append(u)
    parts_rule = csv_parts() if rule_check else {}
    for (code, level), us in sorted(floors.items()):
        tag = f'{code} level {level}'
        n = us[0]['parts']
        if sorted(u['part'] for u in us) != list(range(1, len(us) + 1)) or any(u['parts'] != len(us) for u in us):
            errs.append(f'{tag}: parts {[u["part"] for u in us]} / parts field {[u["parts"] for u in us]} inconsistent')
        if rule_check:
            if code not in parts_rule:
                errs.append(f'{tag}: {code} is not a target tower in buildings.csv')
            elif parts_rule[code] != n:
                errs.append(f'{tag}: {n} parts but buildings.csv floor plate gives {parts_rule[code]}')
            if level < 0:
                errs.append(f'{tag}: basement levels are out of scope')
        want_type = 'part_floor' if n > 1 else 'whole_floor'
        for u in us:
            if u['unit_type'] != want_type:
                errs.append(f'{u["number"]}: unit_type {u["unit_type"]}, rule gives {want_type}')
            if 'area_is_typed' in u and u['area_is_typed'] is not True:
                errs.append(f'{u["number"]}: area_is_typed is not true')
        for k in ('area_sqft', 'seat_capacity'):
            if len({u[k] is None for u in us}) > 1:
                errs.append(f'{tag}: {k} is null on some parts only (rule 4: null stays null on every part)')
        if len({u['office_status'] for u in us}) > 1:
            errs.append(f'{tag}: parts have different office_status')
        clients = {tuple(sorted(l['client_name'] for l in u['leases'])) for u in us}
        if len(clients) > 1:
            errs.append(f'{tag}: parts have different client lists {sorted(clients)}')
    if rule_check:
        missing = sorted(set(parts_rule) - set(codes))
        if missing:
            errs.append(f'target towers missing from the file: {", ".join(missing)}')
    return errs, warns


# ── diff ───────────────────────────────────────────────────────────────────────

def _int_close(a, b):
    if a is None or b is None:
        return a is None and b is None
    return abs(a - b) <= INT_TOL + EPS


def floor_totals(units):
    tot = {}
    for u in units:
        t = tot.setdefault(floor_key(u), {'area': None, 'cap': None, 'clients': {}})
        for k, src in (('area', 'area_sqft'), ('cap', 'seat_capacity')):
            if u[src] is not None:
                t[k] = (t[k] or 0) + u[src]
        for l in u['leases']:
            c, s = l['client_name'], l['seats']
            t['clients'].setdefault(c, None)
            if s is not None:
                t['clients'][c] = (t['clients'][c] or 0) + s
    return tot


KNOWN_KEYS = {'number', 'code', 'level', 'part', 'parts', 'polygon', 'area_sqft', 'seat_capacity',
              'office_status', 'unit_type', 'leases'}


def diff_data(a, b, la='A', lb='B'):
    """Every difference between two files, as a list of strings (empty = agree)."""
    out = []
    if a.get('towers') != b.get('towers'):
        out.append(f'towers: {la} {a.get("towers")} vs {lb} {b.get("towers")}')
    ua = {u['number']: u for u in a['units']}
    ub = {u['number']: u for u in b['units']}
    for n in sorted(set(ua) - set(ub)):
        out.append(f'{n}: only in {la}')
    for n in sorted(set(ub) - set(ua)):
        out.append(f'{n}: only in {lb}')
    for n in sorted(set(ua) & set(ub)):
        x, y = ua[n], ub[n]
        for k in ('code', 'level', 'part', 'parts', 'office_status', 'unit_type'):
            if x[k] != y[k]:
                out.append(f'{n}: {k} {la} {x[k]!r} vs {lb} {y[k]!r}')
        for k in sorted((set(x) | set(y)) - KNOWN_KEYS):   # e.g. area_is_typed: exact
            if x.get(k) != y.get(k):
                out.append(f'{n}: {k} {la} {x.get(k)!r} vs {lb} {y.get(k)!r}')
        for k in ('area_sqft', 'seat_capacity'):
            if not _int_close(x[k], y[k]):
                out.append(f'{n}: {k} {la} {x[k]} vs {lb} {y[k]} (tolerance +-{INT_TOL})')
        px, py = x['polygon'], y['polygon']
        if len(px) != len(py):
            out.append(f'{n}: polygon has {len(px)} vertices in {la}, {len(py)} in {lb}')
        else:
            for i, (p, q) in enumerate(zip(px, py)):
                d = max(abs(p[0] - q[0]), abs(p[1] - q[1]))
                if d > POLY_TOL + EPS:
                    out.append(f'{n}: vertex {i} {la} {p} vs {lb} {q} (off {d:.3f}, tolerance {POLY_TOL})')
        cx = sorted(l['client_name'] for l in x['leases'])
        cy = sorted(l['client_name'] for l in y['leases'])
        if cx != cy:
            out.append(f'{n}: clients {la} {cx} vs {lb} {cy}')
        else:
            for c in sorted(set(cx)):
                sx = sorted((l['seats'] for l in x['leases'] if l['client_name'] == c), key=lambda s: (s is not None, s))
                sy = sorted((l['seats'] for l in y['leases'] if l['client_name'] == c), key=lambda s: (s is not None, s))
                for s1, s2 in zip(sx, sy):
                    if not _int_close(s1, s2):
                        out.append(f'{n}: {c} seats {la} {s1} vs {lb} {s2} (tolerance +-{INT_TOL})')
    ta, tb = floor_totals(a['units']), floor_totals(b['units'])
    for fk in sorted(set(ta) | set(tb)):
        tag = f'{fk[0]} level {fk[1]} TOTAL'
        if fk not in ta or fk not in tb:
            out.append(f'{tag}: floor only in {la if fk in ta else lb}')
            continue
        x, y = ta[fk], tb[fk]
        for k, name in (('area', 'area_sqft'), ('cap', 'seat_capacity')):
            if x[k] != y[k]:
                out.append(f'{tag}: {name} {la} {x[k]} vs {lb} {y[k]} (must be exact)')
        for c in sorted(set(x['clients']) | set(y['clients'])):
            if x['clients'].get(c, 'absent') != y['clients'].get(c, 'absent'):
                out.append(f'{tag}: {c} seats {la} {x["clients"].get(c, "absent")} vs {lb} {y["clients"].get(c, "absent")} (must be exact)')
    return out


def cmd_diff(pa, pb, rule_check=True):
    a, b = load(pa), load(pb)
    bad = False
    for path, data in ((pa, a), (pb, b)):
        errs, warns = validate(data, rule_check)
        for w in warns:
            print(f'warning: {os.path.basename(path)}: {w}')
        for e in errs:
            print(f'spec problem: {os.path.basename(path)}: {e}')
        bad = bad or bool(errs)
    if a.get('rule') != b.get('rule'):
        print(f'note: rule strings differ: {a.get("rule")!r} vs {b.get("rule")!r}')
    diffs = diff_data(a, b, os.path.basename(pa), os.path.basename(pb))
    for d in diffs:
        print(d)
    if diffs or bad:
        print(f'{len(diffs)} difference(s){" and spec problems" if bad else ""}: split files DO NOT agree')
        return 1
    print(f'split files agree ({len(a["units"])} units, {len(floor_totals(a["units"]))} floors)')
    return 0


# ── SQL generation ─────────────────────────────────────────────────────────────

def _c(v):
    """Compact coordinate: 87.0 -> 87, 12.34567 -> 12.3457."""
    v = round(float(v), 4)
    return int(v) if v == int(v) else v


def _poly(p):
    return [[_c(x), _c(y)] for x, y in p]


def payload(data, per_floor=False):
    """JSON embedded in the DO block. Postcheck: one row per unit ('u'). Precheck: one row per
    floor ('f') with the totals the whole-floor unit must equal and the bbox of all its parts."""
    copies = sum(len(u['leases']) for u in data['units'] if u['part'] > 1)
    body = {'towers': data.get('towers'), 'copies': copies, 'codes': sorted({u['code'] for u in data['units']})}
    if per_floor:
        floors = defaultdict(list)
        for u in data['units']:
            floors[floor_key(u)].append(u)
        tot = floor_totals(data['units'])
        rows = []
        for fk in sorted(floors):
            us = sorted(floors[fk], key=lambda u: u['part'])
            p1 = us[0]
            xs = [v[0] for u in us for v in u['polygon']]
            ys = [v[1] for u in us for v in u['polygon']]
            k1 = Counter(l['client_name'] for l in p1['leases'])
            rows.append([fk[0], fk[1], p1['number'], len(us), tot[fk]['area'], tot[fk]['cap'], p1['office_status'],
                         [[c, s, k1[c]] for c, s in sorted(tot[fk]['clients'].items())],
                         [_c(min(xs)), _c(max(xs)), _c(min(ys)), _c(max(ys))]])
        body['f'] = rows
    else:
        body['u'] = [[u['number'], u['code'], u['level'], u['part'], u['parts'], _poly(u['polygon']),
                      u['area_sqft'], u['seat_capacity'], u['office_status'], u['unit_type'],
                      [[l['client_name'], l['seats']] for l in u['leases']]]
                     for u in sorted(data['units'], key=lambda u: u['number'])]
        body['base'] = BASELINES
    text = json.dumps(body, separators=(',', ':'), ensure_ascii=False)
    if '$J$' in text:
        raise BadInput('payload contains $J$')
    return text, copies


E_CTE = """e as (
    select x->>0 as num, x->>1 as code, (x->>2)::int as lvl, (x->>3)::int as part, (x->>4)::int as parts,
           x->5 as poly, (x->>6)::numeric as area, (x->>7)::int as cap, x->>8 as st, x->>9 as ut, x->10 as leases
      from jsonb_array_elements(v_j->'u') x)"""

L_CTE = """l as (
    select u.id, u.number as num, u.identifier, u.floor_id, u.area_sqft as area, u.status::text as ustatus,
           ob.code, fr.level as lvl, ou.office_status::text as st, ou.unit_type::text as ut,
           ou.area_is_typed as typed, ou.seat_capacity as cap
      from public.units u
      join public.office_buildings ob on ob.building_id = u.building_id
      left join public.floors fr on fr.id = u.floor_id
      left join public.office_units ou on ou.unit_id = u.id
     where u.project_id = v_proj and ob.code = any(v_codes))"""

F_CTE = """f as (
    select x->>0 as code, (x->>1)::int as lvl, x->>2 as num1, (x->>3)::int as parts, (x->>4)::numeric as area,
           (x->>5)::int as cap, x->>6 as st, x->7 as clients, x->8 as bbox
      from jsonb_array_elements(v_j->'f') x)"""

EL_CTE = """el as (
    select e.num, e.code, e.lvl, e.part, x->>0 as c, (x->>1)::int as s
      from e cross join lateral jsonb_array_elements(e.leases) x)"""

LL_CTE = """ll as (
    select l.num, l.code, l.lvl, ol.client_name as c, ol.seats as s
      from l join public.office_leases ol on ol.unit_id = l.id)"""

STATUS_MAP = ("case {0} when 'available' then 'available' when 'reserved' then 'negotiation' "
              "when 'occupied' then 'booked' when 'notice' then 'booked' else 'blocked' end")


def check(name, inner):
    """A check whose inner query yields one text column `m` per problem."""
    return f"""
  -- {name}
  select count(*), string_agg(m, '; ') filter (where rn <= 8) into v_cnt, v_txt
    from (select m, row_number() over () as rn from (
{inner}
    ) q0) q1;
  if v_cnt > 0 then v_fail := v_fail || format('%s: %s problem(s): %s', {sql_str(name)}, v_cnt, v_txt); end if;
  n := n + 1;
"""


def sql_str(s):
    return "'" + s.replace("'", "''") + "'"


def block(title, ok_word, body, pl, header_lines):
    head = '\n'.join('-- ' + h if h else '--' for h in header_lines)
    return f"""{head}

do $$
declare
  v_j     jsonb := $J${pl}$J$::jsonb;
  v_proj  uuid;
  v_codes text[];
  v_fail  text[] := '{{}}';
  v_cnt   bigint;
  v_txt   text;
  n       int := 0;
begin
  select p.id into v_proj
    from public.projects p join public.companies co on co.id = p.company_id
   where p.slug = 'manyata-tech-park' and co.slug = 'office-demo';
  if v_proj is null then raise exception 'CHECK FAILED: project manyata-tech-park (office-demo) not found'; end if;
  select array_agg(x) into v_codes from jsonb_array_elements_text(v_j->'codes') x;
{body}
  if array_length(v_fail, 1) > 0 then
    raise exception 'CHECK FAILED: % of % checks failed: %', array_length(v_fail, 1), n, array_to_string(v_fail, ' || ');
  end if;
  raise exception '{ok_word}: all % checks passed ({title})', n;
end $$;
"""


COMMON_TOWERS = f"""
  -- target towers
  select count(*) into v_cnt
    from public.office_buildings ob join public.buildings b on b.id = ob.building_id
   where ob.project_id = v_proj and ob.code = any(v_codes) and b.kind::text = 'tower';
  if coalesce(array_length(v_codes, 1), 0) <> {TARGET_TOWERS} or (v_j->>'towers')::int <> {TARGET_TOWERS} or v_cnt <> {TARGET_TOWERS} then
    v_fail := v_fail || format('target towers: file names %s (towers=%s), live towers found %s, want {TARGET_TOWERS}',
                               coalesce(array_length(v_codes, 1), 0), v_j->>'towers', v_cnt);
  end if;
  n := n + 1;
"""


def gen_precheck(data):
    pl, copies = payload(data, per_floor=True)
    nfloors = len(floor_totals(data['units']))
    body = COMMON_TOWERS + f"""
  -- target unit / lease counts before the split
  select count(*) into v_cnt from public.units u join public.office_buildings ob on ob.building_id = u.building_id
   where u.project_id = v_proj and ob.code = any(v_codes);
  if v_cnt <> {TARGET_UNITS_BEFORE} or {nfloors} <> {TARGET_UNITS_BEFORE} then
    v_fail := v_fail || format('unit count: live %s, file floors {nfloors}, want {TARGET_UNITS_BEFORE}', v_cnt);
  end if;
  n := n + 1;
  select count(*) into v_cnt from public.office_leases ol join public.units u on u.id = ol.unit_id
    join public.office_buildings ob on ob.building_id = u.building_id
   where u.project_id = v_proj and ob.code = any(v_codes);
  if v_cnt <> {TARGET_LEASES_BEFORE} then v_fail := v_fail || format('target leases: live %s, want {TARGET_LEASES_BEFORE}', v_cnt); end if;
  n := n + 1;
  select count(*) into v_cnt from public.office_leases ol where ol.project_id = v_proj;
  if v_cnt <> {PROJECT_LEASES_BEFORE} then v_fail := v_fail || format('Manyata leases: live %s, want {PROJECT_LEASES_BEFORE}', v_cnt); end if;
  n := n + 1;
""" + check('floor set (target floors, level >= 0, live vs file)', f"""
    with {F_CTE},
    lf as (select ob.code, fr.level as lvl from public.floors fr join public.office_buildings ob on ob.building_id = fr.building_id
            where ob.project_id = v_proj and ob.code = any(v_codes) and fr.level >= 0),
    ef as (select code, lvl from f)
    select format('%s level %s not in file', code, lvl) as m from (select * from lf except select * from ef) a
    union all
    select format('%s level %s not live', code, lvl) from (select * from ef except select * from lf) b
""") + check('one whole-floor unit per floor (and none off a floor or below ground)', f"""
    with {L_CTE}
    select format('%s level %s has %s units', code, lvl, count(*)) as m from l where lvl >= 0 group by code, lvl having count(*) <> 1
    union all
    select format('%s on level %s', num, coalesce(lvl::text, 'none')) from l where lvl is null or lvl < 0
""") + check('whole-floor unit matches the file per floor (name, type, typed, identifier, area, capacity, status)', f"""
    with {F_CTE}, {L_CTE}
    select m from (
      select format('%s level %s: %s', f.code, f.lvl, concat_ws(', ',
        case when l.num is distinct from f.num1 then format('unit %s want %s', l.num, f.num1) end,
        case when l.ut is distinct from 'whole_floor' then format('unit_type %s', l.ut) end,
        case when l.typed is not true then 'area_is_typed not true' end,
        case when l.identifier is distinct from l.num then format('identifier %s', l.identifier) end,
        case when l.area is distinct from f.area then format('area %s, file total %s', l.area, f.area) end,
        case when l.cap is distinct from f.cap then format('capacity %s, file total %s', l.cap, f.cap) end,
        case when l.st is distinct from f.st then format('status %s, file %s', l.st, f.st) end)) as m
        from f left join l on l.code = f.code and l.lvl = f.lvl
    ) z where m !~ ': $'
""") + check('per-client lease seats and lease counts per floor', f"""
    with {F_CTE}, {L_CTE}, {LL_CTE},
    ec as (select f.code, f.lvl, x->>0 as c, (x->>1)::bigint as s, (x->>2)::bigint as k
             from f cross join lateral jsonb_array_elements(f.clients) x),
    lc as (select code, lvl, c, sum(s) as s, count(*) as k from ll group by code, lvl, c)
    select format('%s level %s %s: live %s seats in %s lease(s), file %s seats in %s lease(s)',
                  coalesce(ec.code, lc.code), coalesce(ec.lvl, lc.lvl), coalesce(ec.c, lc.c), lc.s, lc.k, ec.s, ec.k) as m
      from ec full join lc on lc.code = ec.code and lc.lvl = ec.lvl and lc.c = ec.c
     where lc.s is distinct from ec.s or lc.k is distinct from ec.k or ec.k is null or lc.k is null
""") + check('floor polygon: the file parts span the live polygon bbox (+-0.25 px)', f"""
    with {F_CTE}, {L_CTE},
    lp as (select l.code, l.lvl, s.polygon from l join public.unit_shapes s on s.unit_id = l.id and s.is_primary and s.floor_id = l.floor_id),
    lb as (select code, lvl, min((v->>0)::numeric) x0, max((v->>0)::numeric) x1, min((v->>1)::numeric) y0, max((v->>1)::numeric) y1
             from lp cross join lateral jsonb_array_elements(lp.polygon) v group by code, lvl)
    select format('%s level %s: bbox live [%s..%s]x[%s..%s] file [%s..%s]x[%s..%s]', f.code, f.lvl,
                  lb.x0, lb.x1, lb.y0, lb.y1, f.bbox->>0, f.bbox->>1, f.bbox->>2, f.bbox->>3) as m
      from f left join lb on lb.code = f.code and lb.lvl = f.lvl
     where lb.code is null or abs(lb.x0 - (f.bbox->>0)::numeric) > {POLY_TOL} or abs(lb.x1 - (f.bbox->>1)::numeric) > {POLY_TOL}
        or abs(lb.y0 - (f.bbox->>2)::numeric) > {POLY_TOL} or abs(lb.y1 - (f.bbox->>3)::numeric) > {POLY_TOL}
""")
    header = [
        'Manyata modelled unit split: PRECHECK, run on the LIVE database BEFORE the split.',
        'GENERATED by supabase/seed/manyata/compare_split.py precheck split_expected.json; do not edit.',
        'Spec: docs/superpowers/specs/2026-11-24-manyata-unit-split.md',
        '',
        'Read-only: one DO block that ALWAYS ends by raising, so nothing is kept.',
        '  Success: SPLIT PRECHECK OK: all <n> checks passed (...)',
        '  Failure: CHECK FAILED: <k> of <n> checks failed: <check>: <problems> || ...',
        'Asserts: 27 target towers, 287 units (one whole-floor unit per floor, level >= 0), 265 target',
        'leases / 336 Manyata leases; per floor, the live unit name, area_sqft, seat_capacity, office_status',
        'and per-client lease seats (and lease counts) equal the expected file\'s per-floor totals; the',
        'file\'s parts span the live floor polygon (bbox +-0.25 px; the postcheck compares every vertex).',
        'Run as postgres (Supabase MCP execute_sql).',
    ]
    return block(f'{TARGET_TOWERS} towers, {nfloors} floors match {os.path.basename(SRC[0])}', 'SPLIT PRECHECK OK',
                 body, pl, header)


def gen_postcheck(data):
    pl, copies = payload(data)
    nunits = len(data['units'])
    base_live = """
          select jsonb_build_object(
            'floors', (select count(*) from public.floors fr where fr.building_id = bb.id)::text,
            'units', (select count(*) from public.units u where u.building_id = bb.id)::text,
            'area', (select coalesce(sum(u.area_sqft), 0) from public.units u where u.building_id = bb.id)::text,
            'cap', (select coalesce(sum(ou.seat_capacity), 0) from public.units u join public.office_units ou on ou.unit_id = u.id
                     where u.building_id = bb.id)::text,
            'leases', (select count(*) from public.office_leases ol join public.units u on u.id = ol.unit_id
                        where u.building_id = bb.id)::text,
            'seats', (select coalesce(sum(ol.seats), 0) from public.office_leases ol join public.units u on u.id = ol.unit_id
                       where u.building_id = bb.id)::text,
            'units_md5', (select coalesce(md5(string_agg(u.number||'|'||u.identifier||'|'||coalesce(u.area_sqft::text,'')||'|'||
                            u.status::text||'|'||coalesce(ou.seat_capacity::text,'')||'|'||ou.office_status::text||'|'||
                            ou.unit_type::text||'|'||ou.area_is_typed::text, ';' order by u.number)), '')
                            from public.units u join public.office_units ou on ou.unit_id = u.id where u.building_id = bb.id),
            'shapes_md5', (select coalesce(md5(string_agg(u.number||'|'||coalesce(s.floor_id::text,'')||'|'||s.polygon::text||'|'||
                             s.is_primary::text, ';' order by u.number, s.polygon::text)), '')
                             from public.unit_shapes s join public.units u on u.id = s.unit_id where u.building_id = bb.id),
            'leases_md5', (select coalesce(md5(string_agg(u.number||'|'||ol.client_name||'|'||coalesce(ol.seats::text,'')||'|'||
                             coalesce(ol.start_date::text,'')||'|'||coalesce(ol.end_date::text,''), ';'
                             order by u.number, ol.client_name, ol.seats, ol.start_date)), '')
                             from public.office_leases ol join public.units u on u.id = ol.unit_id where u.building_id = bb.id)
          ) as j"""
    body = COMMON_TOWERS + check('unit set in the target towers equals the file', f"""
    with {E_CTE}, {L_CTE}
    select format('missing %s', e.num) as m from e where not exists (select 1 from l where l.num = e.num)
    union all
    select format('unexpected %s', l.num) from l where not exists (select 1 from e where e.num = l.num)
    union all
    select format('duplicate %s', num) from l group by num having count(*) > 1
""") + check('unit fields (floor, status, type, typed, identifier, area +-1, capacity +-1)', f"""
    with {E_CTE}, {L_CTE}
    select m from (
      select format('%s: %s', e.num, concat_ws(', ',
        case when l.code is distinct from e.code or l.lvl is distinct from e.lvl then format('on %s level %s, want %s level %s', l.code, l.lvl, e.code, e.lvl) end,
        case when l.st is distinct from e.st then format('status %s want %s', l.st, e.st) end,
        case when l.ustatus is distinct from {STATUS_MAP.format('e.st')} then format('units.status %s', l.ustatus) end,
        case when l.ut is distinct from e.ut then format('unit_type %s want %s', l.ut, e.ut) end,
        case when l.typed is not true then 'area_is_typed not true' end,
        case when l.identifier is distinct from l.num then format('identifier %s', l.identifier) end,
        case when (l.area is null) <> (e.area is null) or abs(l.area - e.area) > {INT_TOL} then format('area %s want %s', l.area, e.area) end,
        case when (l.cap is null) <> (e.cap is null) or abs(l.cap - e.cap) > {INT_TOL} then format('capacity %s want %s', l.cap, e.cap) end)) as m
        from e join l on l.num = e.num
    ) z where m !~ ': $'
""") + check('exactly one shape per unit: primary, on its own floor', f"""
    with {L_CTE}
    select format('%s: %s shape(s), %s primary on its floor', l.num, count(s.id),
                  count(s.id) filter (where s.is_primary and s.floor_id = l.floor_id)) as m
      from l left join public.unit_shapes s on s.unit_id = l.id
     group by l.num, l.floor_id
    having count(s.id) <> 1 or count(s.id) filter (where s.is_primary and s.floor_id = l.floor_id) <> 1
""") + check('primary polygon: same vertex count, every vertex +-0.25 px', f"""
    with {E_CTE}, {L_CTE},
    lp as (select l.num, s.polygon from l join public.unit_shapes s on s.unit_id = l.id and s.is_primary and s.floor_id = l.floor_id)
    select format('%s: %s vertices want %s', e.num, jsonb_array_length(lp.polygon), jsonb_array_length(e.poly)) as m
      from e join lp on lp.num = e.num where jsonb_array_length(lp.polygon) <> jsonb_array_length(e.poly)
    union all
    select format('%s: vertex %s is (%s,%s) want (%s,%s)', e.num, a.i, a.v->>0, a.v->>1, b.w->>0, b.w->>1)
      from e join lp on lp.num = e.num and jsonb_array_length(lp.polygon) = jsonb_array_length(e.poly)
      cross join lateral jsonb_array_elements(lp.polygon) with ordinality a(v, i)
      cross join lateral jsonb_array_elements(e.poly) with ordinality b(w, k)
     where b.k = a.i and (abs((a.v->>0)::numeric - (b.w->>0)::numeric) > {POLY_TOL}
                          or abs((a.v->>1)::numeric - (b.w->>1)::numeric) > {POLY_TOL})
""") + check('client names per unit (exact, one row per lease)', f"""
    with {E_CTE}, {L_CTE}, {EL_CTE}, {LL_CTE},
    ec as (select num, string_agg(c, '|' order by c collate "C") as cs from el group by num),
    lc as (select num, string_agg(c, '|' order by c collate "C") as cs from ll group by num)
    select format('%s: clients [%s] want [%s]', e.num, coalesce(lc.cs, ''), coalesce(ec.cs, '')) as m
      from e join l on l.num = e.num left join ec on ec.num = e.num left join lc on lc.num = e.num
     where coalesce(lc.cs, '') <> coalesce(ec.cs, '')
""") + check('lease seats per unit +-1', f"""
    with {E_CTE}, {L_CTE}, {EL_CTE}, {LL_CTE},
    er as (select num, c, s, row_number() over (partition by num, c order by s nulls first) as r from el),
    lr as (select num, c, s, row_number() over (partition by num, c order by s nulls first) as r from ll)
    select format('%s %s: seats %s want %s', er.num, er.c, lr.s, er.s) as m
      from er join lr on lr.num = er.num and lr.c = er.c and lr.r = er.r
     where (lr.s is null) <> (er.s is null) or abs(lr.s - er.s) > {INT_TOL}
""") + check('per-floor TOTALS exact (area, capacity)', f"""
    with {E_CTE}, {L_CTE},
    ef as (select code, lvl, sum(area) as a, sum(cap) as c from e group by code, lvl),
    lf as (select code, lvl, sum(area) as a, sum(cap) as c from l group by code, lvl)
    select format('%s level %s: area %s want %s, capacity %s want %s', ef.code, ef.lvl, lf.a, ef.a, lf.c, ef.c) as m
      from ef left join lf on lf.code = ef.code and lf.lvl = ef.lvl
     where lf.code is null or lf.a is distinct from ef.a or lf.c is distinct from ef.c
""") + check('per-floor TOTALS exact (seats per client)', f"""
    with {E_CTE}, {L_CTE}, {EL_CTE}, {LL_CTE},
    ec as (select code, lvl, c, sum(s) as s from el group by code, lvl, c),
    lc as (select code, lvl, c, sum(s) as s from ll group by code, lvl, c)
    select format('%s level %s %s: seats %s want %s', coalesce(ec.code, lc.code), coalesce(ec.lvl, lc.lvl),
                  coalesce(ec.c, lc.c), lc.s, ec.s) as m
      from ec full join lc on lc.code = ec.code and lc.lvl = ec.lvl and lc.c = ec.c
     where ec.code is null or lc.code is null or lc.s is distinct from ec.s
""") + check('new parts copy office fields from part 1 (rule 6)', f"""
    with {E_CTE}, {L_CTE},
    p1 as (select e.code, e.lvl, l.id from e join l on l.num = e.num where e.part = 1)
    select format('%s: office fields differ from part 1', l.num) as m
      from e join l on l.num = e.num join p1 on p1.code = e.code and p1.lvl = e.lvl
      join public.office_units a on a.unit_id = l.id
      join public.office_units b on b.unit_id = p1.id
     where e.part > 1
       and (a.office_status, a.fit_out, a.asking_rent, a.asking_rent_basis, a.asking_deposit, a.available_from, a.cabins, a.meeting_rooms)
           is distinct from
           (b.office_status, b.fit_out, b.asking_rent, b.asking_rent_basis, b.asking_deposit, b.available_from, b.cabins, b.meeting_rooms)
""") + check('lease copies equal a part-1 lease in every column but id/unit_id/seats/timestamps (rule 7)', f"""
    with {E_CTE}, {L_CTE},
    p1 as (select e.code, e.lvl, l.id from e join l on l.num = e.num where e.part = 1)
    select format('%s: %s lease is not a copy of a part-1 lease', l.num, ol.client_name) as m
      from e join l on l.num = e.num join p1 on p1.code = e.code and p1.lvl = e.lvl
      join public.office_leases ol on ol.unit_id = l.id
     where e.part > 1
       and not exists (select 1 from public.office_leases o1
                        where o1.unit_id = p1.id
                          and (to_jsonb(o1) - array['id','unit_id','seats','created_at','updated_at'])
                            = (to_jsonb(ol) - array['id','unit_id','seats','created_at','updated_at']))
""") + check('detailed (C4, D4, G3, L6) and amenity towers unchanged since 24 Nov 2026', f"""
    select format('%s %s is %s, was %s', bk.key, k.key, coalesce(lv.j->>k.key, 'missing'), k.value #>> '{{}}') as m
      from jsonb_each(v_j->'base') bk
      left join lateral (select bb.id from public.buildings bb join public.office_buildings ob on ob.building_id = bb.id
                          where ob.project_id = v_proj and ob.code = bk.key) bx on true
      left join lateral ({base_live}
          from (select bx.id) bb) lv on true
      cross join lateral jsonb_each(bk.value) k
     where bx.id is null or (lv.j->>k.key) is distinct from (k.value #>> '{{}}')
""") + f"""
  -- lease totals: 336 + one copy per lease on every new part
  select count(*) into v_cnt from public.office_leases ol where ol.project_id = v_proj;
  if v_cnt <> {PROJECT_LEASES_BEFORE} + (v_j->>'copies')::int then
    v_fail := v_fail || format('Manyata leases: live %s, want {PROJECT_LEASES_BEFORE} + %s copies', v_cnt, v_j->>'copies');
  end if;
  n := n + 1;
  select count(*) into v_cnt from public.office_leases ol join public.units u on u.id = ol.unit_id
    join public.office_buildings ob on ob.building_id = u.building_id
   where u.project_id = v_proj and ob.code = any(v_codes);
  if v_cnt <> {TARGET_LEASES_BEFORE} + (v_j->>'copies')::int then
    v_fail := v_fail || format('target leases: live %s, want {TARGET_LEASES_BEFORE} + %s copies', v_cnt, v_j->>'copies');
  end if;
  n := n + 1;
""" + check('no unit\'s current lease seats exceed its capacity (whole Manyata project)', """
    select format('%s: current seats %s > capacity %s', u.number, sum(ol.seats), ou.seat_capacity) as m
      from public.units u join public.office_units ou on ou.unit_id = u.id
      join public.office_leases ol on ol.unit_id = u.id
     where u.project_id = v_proj and ol.seats is not null and ou.seat_capacity is not null
       and (ol.start_date is null or ol.start_date <= current_date)
       and (ol.end_date is null or ol.end_date >= current_date)
     group by u.number, ou.seat_capacity
    having sum(ol.seats) > ou.seat_capacity
""")
    header = [
        'Manyata modelled unit split: POSTCHECK, run on the LIVE database AFTER the split.',
        'GENERATED by supabase/seed/manyata/compare_split.py postcheck split_expected.json; do not edit.',
        'Spec: docs/superpowers/specs/2026-11-24-manyata-unit-split.md',
        '',
        'Read-only: one DO block that ALWAYS ends by raising, so nothing is kept.',
        '  Success: SPLIT POSTCHECK OK: all <n> checks passed (...)',
        '  Failure: CHECK FAILED: <k> of <n> checks failed: <check>: <problems> || ...',
        f'Asserts: the 27 target towers hold exactly the file\'s {nunits} units; per unit floor, office_status (and',
        'units.status), unit_type, area_is_typed = true, identifier = number, client names exact; area_sqft,',
        'seat_capacity and lease seats +-1; one primary shape on its floor with the same vertex count and every',
        'vertex +-0.25 px; per-floor totals (area, capacity, seats per client) exact; new parts copy part 1\'s',
        'office fields and leases (rules 6-7); C4/D4/G3/L6 and the amenity towers unchanged (baselines',
        f'captured 24 Nov 2026); Manyata leases = 336 + {copies} copies; no current lease over capacity.',
        'Run as postgres (Supabase MCP execute_sql).',
    ]
    return block(f'{nunits} units in {TARGET_TOWERS} towers match {os.path.basename(SRC[0])}', 'SPLIT POSTCHECK OK',
                 body, pl, header)


SRC = ['split_expected.json']


def cmd_gen(kind, path, rule_check=True):
    data = load(path)
    SRC[0] = path
    errs, warns = validate(data, rule_check)
    for w in warns:
        print(f'warning: {w}', file=sys.stderr)
    if errs:
        for e in errs:
            print(f'spec problem: {e}', file=sys.stderr)
        print(f'{len(errs)} spec problem(s) in {path}: no SQL written', file=sys.stderr)
        return 1
    sql = gen_precheck(data) if kind == 'precheck' else gen_postcheck(data)
    sys.stdout.write(sql)
    print(f'{kind}: {len(sql.encode("utf-8")) / 1024:.1f} KB written', file=sys.stderr)
    return 0


# ── selftest ───────────────────────────────────────────────────────────────────

def cmd_selftest():
    base = load(os.path.join(FIXTURES, 'base.json'))
    cases = [  # fixture, expect agree?, substring that must appear in the differences
        ('base.json', True, None),
        ('within.json', True, None),
        ('beyond_vertex.json', False, 'vertex 1'),
        ('vertex_count.json', False, 'vertices in'),
        ('beyond_area.json', False, 'area_sqft base.json 20000 vs beyond_area.json 19998'),
        ('total_off.json', False, 'TOTAL: area_sqft'),
        ('seats_total_off.json', False, 'TOTAL: Acme seats'),
        ('beyond_seats.json', False, 'Acme seats base.json 120 vs beyond_seats.json 122'),
        ('client_off.json', False, "clients"),
        ('status_off.json', False, 'office_status'),
        ('missing_unit.json', False, 'X1-0102: only in base.json'),
    ]
    fails = 0
    for name, agree, needle in cases:
        other = load(os.path.join(FIXTURES, name))
        d = diff_data(base, other, 'base.json', name)
        ok = (not d) if agree else (bool(d) and any(needle in x for x in d))
        print(f'{"PASS" if ok else "FAIL"} {name}: {len(d)} difference(s)' + ('' if ok else f' {d}'))
        fails += not ok
    # validation: base fixture is spec-clean apart from the CSV rule (fixture tower X1 is not real)
    errs, _ = validate(base, rule_check=False)
    ok = not errs
    print(f'{"PASS" if ok else "FAIL"} validate base.json' + ('' if ok else f' {errs}'))
    fails += not ok
    bad = load(os.path.join(FIXTURES, 'missing_unit.json'))
    errs, _ = validate(bad, rule_check=False)
    ok = any('parts' in e for e in errs)
    print(f'{"PASS" if ok else "FAIL"} validate missing_unit.json flags the broken part sequence' + ('' if ok else f' {errs}'))
    fails += not ok
    errs, _ = validate(base, rule_check=True)
    ok = any('not a target tower' in e for e in errs)
    print(f'{"PASS" if ok else "FAIL"} rule check flags a tower absent from buildings.csv')
    fails += not ok
    # the SQL generators run and embed the payload
    for kind in ('precheck', 'postcheck'):
        SRC[0] = 'base.json'
        sql = gen_precheck(base) if kind == 'precheck' else gen_postcheck(base)
        ok = (sql.count('do $$') == 1 and sql.rstrip().endswith('end $$;') and '"X1-0101"' in sql
              and f'SPLIT {kind.upper()} OK' in sql and 'CHECK FAILED' in sql)
        print(f'{"PASS" if ok else "FAIL"} generate {kind} ({len(sql)} bytes)')
        fails += not ok
    print('selftest OK' if not fails else f'selftest: {fails} FAILED')
    return 1 if fails else 0


def main(argv):
    rule_check = '--no-rule-check' not in argv
    args = [a for a in argv if a != '--no-rule-check']
    try:
        if args[:1] == ['diff'] and len(args) == 3:
            return cmd_diff(args[1], args[2], rule_check)
        if args[:1] in (['precheck'], ['postcheck']) and len(args) == 2:
            return cmd_gen(args[0], args[1], rule_check)
        if args == ['selftest']:
            return cmd_selftest()
    except BadInput as exc:
        print(f'bad input: {exc}', file=sys.stderr)
        return 2
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
