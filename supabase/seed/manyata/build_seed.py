"""Builds supabase/seed/office_demo_manyata.sql — the Manyata Tech Park demo
for the managed-office viewer (decisions 29–32 in docs/managed-office/06).

Inputs (this folder):
  buildings.csv      curated building list: code, name, parcel, kind, OSM match,
                     levels above ground (G counts), floor plate, year, split, tenants
  availability.csv   available spaces from the owner's Oct-2026 list:
                     code, level (G = 0), unit (blank = every unit on the floor)
  osm_buildings.json OpenStreetMap outlines (© OpenStreetMap contributors, ODbL)

Run:  python -I supabase/seed/manyata/build_seed.py
Writes one SQL file (a DO block fed by a JSON payload) and prints the counts
the database must show afterwards.
"""
import csv
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'office_demo_manyata.sql')

LAT0, LON0 = 13.0481, 77.6199          # park centre
MARGIN_M = 40                           # empty ground around the outlines
FLOOR_H = 4.0                           # office floor-to-floor, metres
NOTE = 'Illustrative demo terms — not the actual lease.'
RENT_ASK = 125                          # ₹/sq ft/month asking (Oct-2026 deck)
RENT_ASK_MFAR = 130
RENT_LEASE = 107                        # ₹/sq ft/month blended in-place (REIT, Oct 2026)
SPLITS = {'wings': [0.5], 'halves': [0.5], 'parts3': [1 / 3, 2 / 3], 'split58': [0.58]}


# ── geometry (same rules as web/lib/office/geometry.ts) ─────────────────────

def area(p):
    s = 0.0
    for i in range(len(p)):
        a, b = p[i], p[(i + 1) % len(p)]
        s += a[0] * b[1] - b[0] * a[1]
    return abs(s) / 2


def clip_x(p, c, keep_right):
    inside = (lambda q: q[0] >= c) if keep_right else (lambda q: q[0] <= c)
    out = []
    for i in range(len(p)):
        cur, prev = p[i], p[i - 1]
        if inside(cur) != inside(prev):
            t = (c - prev[0]) / (cur[0] - prev[0])
            out.append([c, prev[1] + t * (cur[1] - prev[1])])
        if inside(cur):
            out.append(cur)
    return out


def split_x(p, fractions):
    xs = [q[0] for q in p]
    x0, x1 = min(xs), max(xs)
    edges = [x0] + [x0 + f * (x1 - x0) for f in sorted(fractions)] + [x1]
    pieces = []
    for a, b in zip(edges, edges[1:]):
        piece = clip_x(clip_x(p, a, True), b, False)
        if len(piece) >= 3 and area(piece) > 1e-9:
            pieces.append(piece)
    return pieces


def r1(p):
    return [[round(x, 1), round(y, 1)] for x, y in p]


# ── inputs ───────────────────────────────────────────────────────────────────

def load_osm():
    d = json.load(open(os.path.join(HERE, 'osm_buildings.json'), encoding='utf-8'))
    return d['elements'] if isinstance(d, dict) else d


def outline_of(el):
    """Lat/lon ring of an OSM element; a relation without geometry falls back to its bounds."""
    if el.get('geometry'):
        pts = [(g['lat'], g['lon']) for g in el['geometry']]
        if len(pts) > 1 and pts[0] == pts[-1]:
            pts = pts[:-1]
        return pts, False
    b = el['bounds']
    return [(b['maxlat'], b['minlon']), (b['maxlat'], b['maxlon']), (b['minlat'], b['maxlon']), (b['minlat'], b['minlon'])], True


def to_metres(pts):
    k = math.cos(math.radians(LAT0))
    return [[(lon - LON0) * 111320 * k, -(lat - LAT0) * 110540] for lat, lon in pts]   # x east, y south


def find(osm, name, ref):
    for el in osm:
        t = el.get('tags', {})
        if name and t.get('name') != name:
            continue
        if ref and t.get('ref') != ref:
            continue
        if not name and not ref:
            continue
        return el
    return None


def main():
    osm = load_osm()
    rows = list(csv.DictReader(open(os.path.join(HERE, 'buildings.csv'), encoding='utf-8')))
    avail = list(csv.DictReader(open(os.path.join(HERE, 'availability.csv'), encoding='utf-8')))
    avail_map = {}
    for a in avail:
        avail_map[(a['code'], int(a['level']), int(a['unit']) if a['unit'] else None)] = a

    towers, skipped, bounds_used = [], [], []
    for r in rows:
        el = find(osm, r['osm_name'], r['osm_ref'])
        if el is None:
            skipped.append(r['code'])
            continue
        pts, from_bounds = outline_of(el)
        if from_bounds:
            bounds_used.append(r['code'])
        towers.append({'row': r, 'ring': to_metres(pts)})

    allx = [x for t in towers for x, _ in t['ring']]
    ally = [y for t in towers for _, y in t['ring']]
    dx, dy = MARGIN_M - min(allx), MARGIN_M - min(ally)
    site_w = math.ceil(max(allx) + dx + MARGIN_M)
    site_h = math.ceil(max(ally) + dy + MARGIN_M)

    # Compact payload: per tower the outline, the floor plate and (for split
    # towers) the cut pieces ONCE; per unit only what differs. Area, seats,
    # unit type and lease dates are derived in SQL from these.
    parcels, out_towers, units = [], [], []
    leases = occupied_n = available_n = 0
    counts = {}
    for order, t in enumerate(towers):
        r = t['row']
        ring = r1([[x + dx, y + dy] for x, y in t['ring']])
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        x0, y0 = min(xs), min(ys)
        pw, ph = max(1, math.ceil(max(xs) - x0)), max(1, math.ceil(max(ys) - y0))
        # plan size is an integer (floors.plan_width/height); stretch the shapes to it so
        # units reach the plate edge once the viewer maps plan px onto the outline's bbox
        kx, ky = pw / max(1e-9, max(xs) - x0), ph / max(1e-9, max(ys) - y0)
        floor_poly = r1([[(x - x0) * kx, (y - y0) * ky] for x, y in ring])
        levels = int(r['levels'])
        plate = int(r['floor_plate_sqft'])
        if r['parcel'] not in parcels:
            parcels.append(r['parcel'])
        pieces = split_x(floor_poly, SPLITS[r['split']]) if r['split'] else None
        total = sum(area(p) for p in pieces) if pieces else 1
        tenants = [x for x in r['tenants'].split('|') if x]
        out_towers.append({
            'c': r['code'], 'n': r['name'], 'p': r['parcel'], 'k': r['kind'], 'fp': ring,
            'pw': pw, 'ph': ph,
            'l': levels, 'pl': plate, 'y': int(r['year']), 'o': order,
            'pc': [r1(p) for p in pieces] if pieces else None,
            'sh': [round(area(p) / total, 6) for p in pieces] if pieces else [1],
            'cl': tenants,
        })
        if r['kind'] != 'tower' or plate == 0:
            continue

        for level in range(levels):
            for idx in range(1, (len(pieces) if pieces else 1) + 1):
                a = avail_map.get((r['code'], level, None)) or avail_map.get((r['code'], level, idx))
                blocked = r['code'] == 'H1' or (r['code'] == 'L6' and level == 10 and idx == 1)
                if blocked:
                    u = [level, idx, 'b', 'w', 0, '2026-12-31', -1]
                elif a:
                    available_n += 1
                    ask = RENT_ASK_MFAR if r['parcel'] == 'MFAR' else RENT_ASK
                    fit = 'f' if a['fit_out'] == 'fitted' else 'w'
                    u = [level, idx, 'r' if available_n % 13 == 0 else 'a', fit, ask, a['available_from'] or None, -1]
                else:
                    occupied_n += 1
                    leases += 1
                    ci = (level + idx - 1) % len(tenants) if tenants else -1
                    u = [level, idx, 'n' if occupied_n % 9 == 0 else 'o', 'f', 0, None, ci]
                counts[u[2]] = counts.get(u[2], 0) + 1
                units.append([r['code']] + u)

    payload = {
        'sw': site_w, 'sh': site_h, 'parcels': parcels, 'towers': out_towers, 'units': units,
        'note': NOTE, 'fh': FLOOR_H, 'rent': RENT_LEASE,
    }
    js = json.dumps(payload, separators=(',', ':'), ensure_ascii=False).replace("'", "''")
    sql = TEMPLATE.replace('__PAYLOAD__', js)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(sql)

    names = {'a': 'available', 'r': 'reserved', 'o': 'occupied', 'n': 'notice', 'b': 'blocked'}
    floors = sum(t['l'] for t in out_towers)
    print(f'wrote {os.path.normpath(OUT)} ({os.path.getsize(OUT) // 1024} KB)')
    print(f'towers={len(out_towers)} floors={floors} units={len(units)} leases={leases} parcels={len(parcels)}')
    print('units by status:', json.dumps(dict(sorted((names[k], v) for k, v in counts.items()))))
    print('site', site_w, 'x', site_h, 'm;', 'skipped (no OSM outline):', skipped or 'none', '; outline from bounds:', bounds_used or 'none')


TEMPLATE = r"""-- ============================================================================
-- DEMO DATA — Manyata Tech Park (Bengaluru) for the managed-office viewer.
-- Generated by supabase/seed/manyata/build_seed.py; do not edit by hand.
--
-- Company "Office Demo" (slug office-demo), project "Manyata Tech Park"
-- (slug manyata-tech-park), unpublished draft. Safe to re-run: the project is
-- deleted first (cascades to every office row, leases included).
--
-- Sources: building list and availability curated from the owner's files
-- (Oct-2026 availability list, North Bangalore deck) and public reports
-- (Embassy REIT disclosures, broker listings). Building outlines:
-- © OpenStreetMap contributors, available under the Open Database Licence.
-- Tenant names are public associations with the park; every lease's terms are
-- ILLUSTRATIVE (decision 31) and each lease note says so.
--
-- Payload: towers {c code, n name, p parcel, k kind, fp outline (site m = px),
-- pw/ph plan size, l levels, pl floor plate sq ft, y year, o order, pc cut
-- pieces (floor px) or null, sh piece shares, cl client names};
-- units [code, level, piece, status a|r|o|n|b, fit-out w|f, asking rent or 0,
-- available_from, client index or -1].
-- ============================================================================

do $seed$
declare
  j        jsonb := '__PAYLOAD__';
  v_co     uuid;
  v_proj   uuid;
  v_block  uuid;
  v_bld    uuid;
  v_floor  uuid;
  v_unit   uuid;
  t        jsonb;
  u        jsonb;
  lvl      int;
  parcel   text;
  i        int := 0;
  v_area   numeric;
  v_seats  int;
  v_status text;
  v_year   int;
  v_fp     jsonb;
begin
  insert into public.companies (slug, name) values ('office-demo', 'Office Demo')
    on conflict (slug) do nothing;
  select id into v_co from public.companies where slug = 'office-demo';

  delete from public.projects where company_id = v_co and slug = 'manyata-tech-park';

  insert into public.projects (company_id, slug, name, kind, description, latitude, longitude,
                               identifier_pattern, is_published, map_view_enabled,
                               site_plan_width, site_plan_height)
  values (v_co, 'manyata-tech-park', 'Manyata Tech Park', 'managed_office',
          'Demo model of Embassy Manyata Business Park, Nagavara, Bengaluru — real outlines, illustrative leases.',
          13.0481, 77.6199, '{number}', false, false, (j->>'sw')::int, (j->>'sh')::int)
  returning id into v_proj;

  insert into public.office_projects (project_id, site_m_per_px, amenities)
  values (v_proj, 1, array['Food courts', 'Hilton hotels', 'Convention centre', 'Multi-level car parks', 'ORR flyover access']);

  create temp table _blk (name text primary key, id uuid) on commit drop;
  create temp table _twr (code text primary key, id uuid, t jsonb, floor_poly jsonb) on commit drop;
  create temp table _flr (code text, level int, id uuid, primary key (code, level)) on commit drop;

  for parcel in select jsonb_array_elements_text(j->'parcels') loop
    i := i + 1;
    insert into public.blocks (project_id, company_id, name, display_order)
      values (v_proj, v_co, parcel, i) returning id into v_block;
    insert into public.office_blocks (block_id) values (v_block);
    insert into _blk values (parcel, v_block);
  end loop;

  for t in select * from jsonb_array_elements(j->'towers') loop
    insert into public.buildings (project_id, company_id, block_id, name, kind, footprint,
                                  floor_height_m, is_sellable, display_order)
    values (v_proj, v_co, (select id from _blk where name = t->>'p'), t->>'n',
            (t->>'k')::public.building_kind, t->'fp', (j->>'fh')::numeric, t->>'k' = 'tower', (t->>'o')::int)
    returning id into v_bld;
    -- code: unit names are CODE-FFNN (Phase 4); without it no unit can be added in the editor
    insert into public.office_buildings (building_id, code, description, total_area_sqft, year_built)
      values (v_bld, t->>'c', t->>'c', nullif((t->>'pl')::numeric * (t->>'l')::int, 0), (t->>'y')::int);
    -- the outline in its own bounding box = the floor plan's pixel space
    insert into _twr
    select t->>'c', v_bld, t,
           (select jsonb_agg(jsonb_build_array(
                     round(((p->>0)::numeric - b.x0) * (t->>'pw')::numeric / nullif(b.x1 - b.x0, 0), 1),
                     round(((p->>1)::numeric - b.y0) * (t->>'ph')::numeric / nullif(b.y1 - b.y0, 0), 1)) order by n)
              from jsonb_array_elements(t->'fp') with ordinality as q(p, n))
      from (select min((p->>0)::numeric) x0, min((p->>1)::numeric) y0,
                   max((p->>0)::numeric) x1, max((p->>1)::numeric) y1 from jsonb_array_elements(t->'fp') p) b;

    for lvl in 0 .. (t->>'l')::int - 1 loop
      insert into public.floors (building_id, project_id, company_id, level, label, kind, plan_width, plan_height)
      values (v_bld, v_proj, v_co, lvl, case when lvl = 0 then 'G' else lvl::text end, 'office',
              (t->>'pw')::int, (t->>'ph')::int)
      returning id into v_floor;
      insert into public.office_floors (floor_id, lettable_area_sqft)
        values (v_floor, nullif((t->>'pl')::numeric, 0));
      insert into _flr values (t->>'c', lvl, v_floor);
    end loop;
  end loop;

  for u in select * from jsonb_array_elements(j->'units') loop
    select tw.id, tw.t, tw.floor_poly into v_bld, t, v_fp from _twr tw where tw.code = u->>0;
    select id into v_floor from _flr where code = u->>0 and level = (u->>1)::int;
    v_area  := round((t->>'pl')::numeric * (t->'sh'->>((u->>2)::int - 1))::numeric);
    v_seats := greatest(1, round(v_area / 100)::int);
    v_status := case u->>3 when 'a' then 'available' when 'r' then 'reserved' when 'o' then 'occupied'
                           when 'n' then 'notice' else 'blocked' end;
    -- demo leases start no earlier than 2019 so every 9-year term is still running today
    v_year := least(greatest((t->>'y')::int, 2019), 2026);

    insert into public.units (project_id, company_id, building_id, floor_id, number, identifier, area_sqft)
    values (v_proj, v_co, v_bld, v_floor,
            (u->>0) || '-' || lpad(u->>1, 2, '0') || lpad(u->>2, 2, '0'),
            (u->>0) || '-' || lpad(u->>1, 2, '0') || lpad(u->>2, 2, '0'), v_area)
    returning id into v_unit;
    insert into public.unit_shapes (unit_id, floor_id, company_id, polygon, is_primary)
    values (v_unit, v_floor, v_co,
            case when t->'pc' = 'null'::jsonb then v_fp else t->'pc'->((u->>2)::int - 1) end, true);
    -- area_is_typed: these areas are the owner's floor-plate figures, never drawn areas (Phase 4)
    insert into public.office_units (unit_id, office_status, unit_type, seat_capacity, fit_out,
                                     asking_rent, asking_rent_basis, available_from, area_is_typed)
    values (v_unit, v_status::public.office_status,
            (case when t->'pc' = 'null'::jsonb then 'whole_floor' else 'part_floor' end)::public.office_unit_type,
            v_seats,
            (case u->>4 when 'f' then 'fitted' else 'warm_shell' end)::public.office_fit_out,
            nullif((u->>5)::numeric, 0),
            case when (u->>5)::numeric > 0 then 'per_sqft_month'::public.office_rent_basis end,
            (u->>6)::date, true);
    if (u->>7)::int >= 0 then
      insert into public.office_leases (unit_id, client_name, seats, start_date, end_date, lock_in_until,
                                        notice_period_days, notice_given_on, rent_amount, rent_basis,
                                        deposit_amount, notes)
      values (v_unit, t->'cl'->>((u->>7)::int), v_seats,
              make_date(v_year, 1, 1),
              case when v_status = 'notice' then date '2027-02-28' else make_date(v_year + 9, 12, 31) end,
              make_date(v_year + 3, 1, 1), 90,
              case when v_status = 'notice' then date '2026-09-01' end,
              __RENT__, 'per_sqft_month', __RENT__ * v_area * 12,
              '__NOTE__');
    end if;
  end loop;
end
$seed$;

select
  (select count(*) from public.buildings b join public.projects p on p.id = b.project_id where p.slug = 'manyata-tech-park') as towers,
  (select count(*) from public.floors f join public.projects p on p.id = f.project_id where p.slug = 'manyata-tech-park') as floors,
  (select count(*) from public.units u join public.projects p on p.id = u.project_id where p.slug = 'manyata-tech-park') as units,
  (select count(*) from public.office_leases l join public.projects p on p.id = l.project_id where p.slug = 'manyata-tech-park') as leases;
"""

TEMPLATE = TEMPLATE.replace('__RENT__', str(RENT_LEASE)).replace('__NOTE__', NOTE.replace("'", "''"))

if __name__ == '__main__':
    sys.exit(main())
