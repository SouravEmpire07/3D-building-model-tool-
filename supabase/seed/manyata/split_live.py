"""Manyata demo: modelled unit split, applied to the LIVE database (agent B).

Rule: docs/superpowers/specs/2026-11-24-manyata-unit-split.md (binding).

Input:  split_live_input.json  (read-only export of today's live units/leases for the 27 target towers)
        buildings.csv          (floor_plate_sqft per tower code)
Output: split_live.sql         one DO block that performs the split (keyed by unit / lease ids)
        split_live_dryrun.sql  the same block, ending with an exception so nothing is kept
        split_live_result.json the computed post-split state (format of split_expected.json)

Run:  python -I split_live.py
"""

import csv
import json
import os
import re
from decimal import Decimal, ROUND_HALF_UP
from fractions import Fraction

HERE = os.path.dirname(os.path.abspath(__file__))
DETAILED = {'C4', 'D4', 'G3', 'L6'}
RULE = 'manyata-unit-split v1 (docs/superpowers/specs/2026-11-24-manyata-unit-split.md)'
EPS = 1e-9


class SplitDefect(Exception):
    pass


# ── geometry ────────────────────────────────────────────────────────────────

def parts_for_plate(plate):
    if not plate or plate <= 40000:
        return 1
    if plate <= 60000:
        return 2
    return 3


def clip_half_plane(poly, axis, bound, keep_ge):
    """Sutherland–Hodgman against one axis-aligned half-plane.

    keep_ge: keep points with p[axis] >= bound, else p[axis] <= bound (boundary inclusive).
    Output starts with the clip of the first input vertex (edge last→first)."""
    def inside(p):
        return p[axis] >= bound if keep_ge else p[axis] <= bound

    def cross(a, b):
        t = (bound - a[axis]) / (b[axis] - a[axis])
        q = [0.0, 0.0]
        q[axis] = bound
        o = 1 - axis
        q[o] = a[o] + t * (b[o] - a[o])
        return q

    out = []
    n = len(poly)
    for i in range(n):
        cur = poly[i]
        prev = poly[i - 1]
        if inside(cur):
            if not inside(prev):
                out.append(cross(prev, cur))
            out.append(list(cur))
        elif inside(prev):
            out.append(cross(prev, cur))
    return out


def drop_dupes(poly):
    out = []
    for p in poly:
        if out and abs(p[0] - out[-1][0]) < EPS and abs(p[1] - out[-1][1]) < EPS:
            continue
        out.append(p)
    # the ring is closed: a last vertex equal to the first is a duplicate too
    while len(out) > 1 and abs(out[0][0] - out[-1][0]) < EPS and abs(out[0][1] - out[-1][1]) < EPS:
        out.pop()
    return out


def r1(v):
    """round(v, 1), half away from zero, on the shortest decimal form of the float."""
    d = Decimal(repr(float(v))).quantize(Decimal('0.1'), rounding=ROUND_HALF_UP)
    if d == 0:
        d = Decimal('0.0')  # no negative zero
    return d


def area_exact(poly_dec):
    """Absolute shoelace area as an exact Fraction (coordinates are Decimals)."""
    s = Fraction(0)
    n = len(poly_dec)
    for i in range(n):
        x1, y1 = poly_dec[i]
        x2, y2 = poly_dec[(i + 1) % n]
        s += Fraction(x1) * Fraction(y2) - Fraction(x2) * Fraction(y1)
    return abs(s) / 2


def split_polygon(poly, n):
    """Pieces (lists of [Decimal, Decimal]) in rule order: left→right or top→bottom."""
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    if (x1 - x0) >= (y1 - y0):
        axis, lo, hi = 0, x0, x1
    else:
        axis, lo, hi = 1, y0, y1
    cuts = [lo] + [lo + k * (hi - lo) / n for k in range(1, n)] + [hi]
    pieces = []
    for k in range(1, n + 1):
        piece = [list(map(float, p)) for p in poly]
        # lower bound first, then upper; the outer bbox edges clip nothing and are skipped
        if k > 1:
            piece = clip_half_plane(piece, axis, cuts[k - 1], keep_ge=True)
        if k < n:
            piece = clip_half_plane(piece, axis, cuts[k], keep_ge=False)
        piece = drop_dupes(piece)
        rounded = [[r1(x), r1(y)] for x, y in piece]
        if len(rounded) < 3 or area_exact(rounded) < Fraction(1, 10 ** 6):
            raise SplitDefect(f'degenerate piece {k}/{n}: {rounded}')
        pieces.append(rounded)
    return pieces


# ── allocation ──────────────────────────────────────────────────────────────

def allocate(total, shares):
    """Largest remainder; ties to the lower index. None stays None."""
    if total is None:
        return [None] * len(shares)
    raw = [total * s for s in shares]
    base = [int(r // 1) for r in raw]
    left = total - sum(base)
    order = sorted(range(len(shares)), key=lambda i: (-(raw[i] - base[i]), i))
    for i in order[:left]:
        base[i] += 1
    return base


def fix_seats(seats, caps):
    seats = list(seats)
    for i in range(len(seats)):
        if seats[i] is None or caps[i] is None:
            continue
        while seats[i] > caps[i]:
            for j in range(len(seats)):
                if j != i and seats[j] is not None and caps[j] is not None and seats[j] < caps[j]:
                    seats[i] -= 1
                    seats[j] += 1
                    break
            else:
                raise SplitDefect(f'no spare capacity for seats {seats} caps {caps}')
    return seats


# ── io helpers ──────────────────────────────────────────────────────────────

def poly_json(poly_dec):
    return [[float(x), float(y)] for x, y in poly_dec]


def poly_compact(poly_dec):
    return '[' + ','.join(f'[{x},{y}]' for x, y in poly_dec) + ']'


def checksum(poly):
    """Σ (i+1)·(x + 2y) over the stored polygon, exact to 1 decimal (SQL recomputes it)."""
    s = Decimal(0)
    for i, (x, y) in enumerate(poly):
        s += (i + 1) * (Decimal(repr(float(x))) + 2 * Decimal(repr(float(y))))
    return s


def is_current(lease, today):
    s, e = lease['start_date'], lease['end_date']
    return (s is None or s <= today) and (e is None or e >= today)


def main():
    data = json.load(open(os.path.join(HERE, 'split_live_input.json'), encoding='utf-8'))
    today = data['exported_at'][:10]
    plates = {}
    with open(os.path.join(HERE, 'buildings.csv'), encoding='utf-8', newline='') as fh:
        for row in csv.DictReader(fh):
            if row['kind'] == 'tower' and not row['split'].strip():
                plates[row['code']] = int(row['floor_plate_sqft'] or 0)

    units = data['units']
    codes = {u['code'] for u in units}
    assert len(codes) == 27 and codes == set(plates), (sorted(codes), sorted(plates))
    assert not (codes & DETAILED)
    assert len(units) == 287 and sum(len(u['leases']) for u in units) == 265
    floors = {}
    for u in units:
        assert u['kind'] == 'tower'
        assert floors.setdefault(u['floor_id'], u['id']) == u['id'], 'two units on one floor'
        assert u['number'] == f"{u['code']}-{u['level']:02d}01", u['number']

    result = []
    payload = []
    plans = {}
    new_units = new_leases = 0
    for u in sorted(units, key=lambda r: r['number']):
        ou = u['office_unit']
        n = parts_for_plate(plates[u['code']]) if u['level'] >= 0 else 1
        leases = sorted(u['leases'], key=lambda l: l['id'])
        if n == 1:
            result.append({
                'number': u['number'], 'code': u['code'], 'level': u['level'], 'part': 1, 'parts': 1,
                'polygon': u['polygon'],
                'area_sqft': int(u['area_sqft']), 'seat_capacity': ou['seat_capacity'],
                'office_status': ou['office_status'], 'unit_type': ou['unit_type'],
                'leases': sorted(({'client_name': l['client_name'], 'seats': l['seats']} for l in leases),
                                 key=lambda r: (r['client_name'], r['seats'] if r['seats'] is not None else -1)),
            })
            continue

        pieces = split_polygon(u['polygon'], n)
        areas = [area_exact(p) for p in pieces]
        tot = sum(areas)
        shares = [a / tot for a in areas]
        area_total = int(u['area_sqft'])
        assert area_total == u['area_sqft']
        part_area = allocate(area_total, shares)
        part_cap = allocate(ou['seat_capacity'], shares)
        lease_seats = []  # per lease: per part
        for l in leases:
            s = allocate(l['seats'], shares)
            if l['seats'] is not None and ou['seat_capacity'] is not None:
                s = fix_seats(s, part_cap)
            lease_seats.append(s)
        # the seat-check trigger compares the SUM of current leases with each part's capacity
        for i in range(n):
            if part_cap[i] is not None:
                used = sum(lease_seats[k][i] or 0 for k, l in enumerate(leases)
                           if is_current(l, today) and l['seats'] is not None)
                if used > part_cap[i]:
                    raise SplitDefect(f"{u['number']} part {i + 1}: {used} current seats > capacity {part_cap[i]}")

        prefix = u['number'][:-2]
        for i in range(n):
            result.append({
                'number': f'{prefix}{i + 1:02d}', 'code': u['code'], 'level': u['level'],
                'part': i + 1, 'parts': n,
                'polygon': poly_json(pieces[i]),
                'area_sqft': part_area[i], 'seat_capacity': part_cap[i],
                'office_status': ou['office_status'], 'unit_type': 'part_floor',
                'leases': sorted(({'client_name': l['client_name'], 'seats': lease_seats[k][i]}
                                  for k, l in enumerate(leases)),
                                 key=lambda r: (r['client_name'], r['seats'] if r['seats'] is not None else -1)),
            })
        new_units += n - 1
        new_leases += (n - 1) * len(leases)
        # floor payload: [unit id, prefix, area, cap, polygon checksum, [[lease id, seats], …], plan index]
        # plan (shared by identical floors): [[polygon, area, cap, [seats per lease]], …]
        plan = '[%s]' % ','.join('[%s,%d,%s,[%s]]' % (
            poly_compact(pieces[i]), part_area[i],
            'null' if part_cap[i] is None else part_cap[i],
            ','.join('null' if lease_seats[k][i] is None else str(lease_seats[k][i])
                     for k in range(len(leases))))
            for i in range(n))
        if plan not in plans:
            plans[plan] = len(plans)
        payload.append('["%s","%s",%d,%s,%s,[%s],%d]' % (
            u['id'], prefix, area_total,
            'null' if ou['seat_capacity'] is None else ou['seat_capacity'],
            checksum(u['polygon']),
            ','.join('["%s",%s]' % (l['id'], 'null' if l['seats'] is None else l['seats']) for l in leases),
            plans[plan],
        ))

    result.sort(key=lambda r: r['number'])
    with open(os.path.join(HERE, 'split_live_result.json'), 'w', encoding='utf-8', newline='\n') as fh:
        json.dump({'rule': RULE, 'towers': len(codes), 'units': result}, fh, ensure_ascii=False, indent=1)
        fh.write('\n')

    lease_ids = sorted(l['id'] for u in units for l in u['leases'])
    pj = '{"g":[' + ','.join(plans) + '],"f":[' + ','.join(payload) + ']}'
    assert "'" not in pj
    for name, final in (('split_live.sql', False), ('split_live_dryrun.sql', True)):
        sql = render_sql(pj, len(lease_ids), new_units, new_leases, len(result), final_dry=final)
        with open(os.path.join(HERE, name), 'w', encoding='utf-8', newline='\n') as fh:
            fh.write(sql)
    import hashlib
    print('payload md5', hashlib.md5(pj.encode('utf-8')).hexdigest())
    print(f'towers {len(codes)}, floors split {len(payload)}, units after {len(result)}, '
          f'new units {new_units}, new leases {new_leases}')


SQL = r"""-- ============================================================================
-- Manyata demo — MODELLED unit split of the 27 lettable towers without a detailed
-- layout (all towers except C4, D4, G3, L6), by floor-plate size. Not a survey.
-- Rule: docs/superpowers/specs/2026-11-24-manyata-unit-split.md
-- Generated by supabase/seed/manyata/split_live.py from split_live_input.json
-- (live export %(exported)s); do not edit by hand.%(dry_note)s
--
-- Payload: f = one row per floor that splits (n > 1):
--   [unit id, name prefix CODE-FF, area, capacity, polygon checksum, [[lease id, seats], …], plan index];
-- g = plans shared by identical floors: [[polygon, area, capacity, [seats per lease]] per part, …].
-- Part 1 keeps the existing unit/leases; parts 2..n are new units with lease copies.
-- ============================================================================
do $split$
declare
  j_txt    text := '%(payload)s';
  j        jsonb := j_txt::jsonb;
  v_ids    uuid[];
  f        jsonb;
  pt       jsonb;
  v_plan   jsonb;
  v_unit   uuid;
  v_new    uuid;
  v_floor  uuid;
  v_name   text;
  v_n      int;
  v_cnt    int;
  v_twr    int;
  v_leases int;
  k        int;
  i        int;
  new_u    int := 0;
  new_l    int := 0;
begin
  -- ── guards: nothing has changed since the export, nothing is split yet ─────
  select count(distinct ob.code), count(*), array_agg(u.id) into v_twr, v_cnt, v_ids
    from public.units u
    join public.projects p on p.id = u.project_id
    join public.companies co on co.id = p.company_id
    join public.buildings b on b.id = u.building_id
    join public.office_buildings ob on ob.building_id = b.id
   where p.slug = 'manyata-tech-park' and co.slug = 'office-demo'
     and b.kind = 'tower' and ob.code not in ('C4', 'D4', 'G3', 'L6');
  if v_twr <> 27 or v_cnt <> 287 then
    raise exception 'SPLIT ABORTED: expected 27 towers / 287 units, found % / %', v_twr, v_cnt;
  end if;
  if exists (select 1 from jsonb_array_elements(j->'f') e where not ((e->>0)::uuid = any(v_ids))) then
    raise exception 'SPLIT ABORTED: an exported unit is no longer a target unit';
  end if;
  if exists (select 1 from public.units u
              where u.floor_id in (select floor_id from public.units where id = any(v_ids))
              group by u.floor_id having count(*) > 1) then
    raise exception 'SPLIT ABORTED: a target floor already has more than one unit (already split?)';
  end if;
  select count(*) into v_leases from public.office_leases where unit_id = any(v_ids);
  if v_leases <> %(n_leases)s then
    raise exception 'SPLIT ABORTED: expected %(n_leases)s leases on the target units, found %%', v_leases;
  end if;
  for f in select * from jsonb_array_elements(j->'f') loop
    v_unit := (f->>0)::uuid;
    if not exists (
         select 1 from public.units u join public.office_units ou on ou.unit_id = u.id
          where u.id = v_unit and u.number = (f->>1) || '01' and u.area_sqft = (f->>2)::numeric
            and ou.seat_capacity is not distinct from (f->>3)::int
            and ou.unit_type = 'whole_floor') then
      raise exception 'SPLIT ABORTED: unit % (%01) differs from the export', v_unit, f->>1;
    end if;
    if (select round(sum(q.n * ((q.p->>0)::numeric + 2 * (q.p->>1)::numeric)), 1)
          from public.unit_shapes s
          join public.units u on u.id = s.unit_id and u.floor_id = s.floor_id
          cross join lateral jsonb_array_elements(s.polygon) with ordinality as q(p, n)
         where s.unit_id = v_unit and s.is_primary) is distinct from (f->>4)::numeric then
      raise exception 'SPLIT ABORTED: the floor polygon of %01 differs from the export', f->>1;
    end if;
    if (select count(*) from public.office_leases where unit_id = v_unit)
       <> jsonb_array_length(f->5)
       or exists (select 1 from jsonb_array_elements(f->5) e
                   where not exists (select 1 from public.office_leases l
                                      where l.id = (e->>0)::uuid and l.unit_id = v_unit
                                        and l.seats is not distinct from (e->>1)::int)) then
      raise exception 'SPLIT ABORTED: the leases of %01 differ from the export', f->>1;
    end if;
    if exists (select 1 from public.units u
                where u.project_id = (select project_id from public.units where id = v_unit)
                  and upper(u.number) like (f->>1) || '%%' and u.id <> v_unit) then
      raise exception 'SPLIT ABORTED: a unit named %%… already exists', f->>1;
    end if;
  end loop;

  -- writes without a signed-in caller: the viewer guards are off for this block only
  alter table public.units disable trigger units_guard_viewer;
  alter table public.office_units disable trigger office_units_c_guard_viewer;

  for f in select * from jsonb_array_elements(j->'f') loop
    v_unit := (f->>0)::uuid;
    v_plan := j->'g'->((f->>6)::int);
    v_n := jsonb_array_length(v_plan);
    pt := v_plan->0;
    select floor_id into v_floor from public.units where id = v_unit;

    -- 1. the existing lease(s) keep part 1's share of the seats
    for k in 0 .. jsonb_array_length(f->5) - 1 loop
      update public.office_leases set seats = (pt->3->>k)::int where id = (f->5->k->>0)::uuid;
    end loop;
    -- 2. then part 1's capacity (the capacity trigger checks the seats let)
    update public.office_units set seat_capacity = (pt->>2)::int where unit_id = v_unit;
    -- 3. part 1's shape, area and type
    update public.unit_shapes set polygon = pt->0
     where unit_id = v_unit and floor_id = v_floor and is_primary;
    get diagnostics v_cnt = row_count;
    if v_cnt <> 1 then raise exception 'SPLIT FAILED: % primary shapes for %01', v_cnt, f->>1; end if;
    update public.units set area_sqft = (pt->>1)::numeric where id = v_unit;
    update public.office_units set unit_type = 'part_floor', area_is_typed = true where unit_id = v_unit;

    -- 4. parts 2..n: new units, office rows, shapes and lease copies
    for i in 1 .. v_n - 1 loop
      pt := v_plan->i;
      v_name := (f->>1) || lpad((i + 1)::text, 2, '0');
      insert into public.units (project_id, company_id, building_id, floor_id, number, identifier, area_sqft)
        select u.project_id, u.company_id, u.building_id, u.floor_id, v_name, v_name, (pt->>1)::numeric
          from public.units u where u.id = v_unit
        returning id into v_new;
      insert into public.office_units (unit_id, office_status, unit_type, seat_capacity, fit_out,
                                       asking_rent, asking_rent_basis, asking_deposit, available_from,
                                       cabins, meeting_rooms, area_is_typed)
        select v_new, ou.office_status, 'part_floor'::public.office_unit_type, (pt->>2)::int, ou.fit_out,
               ou.asking_rent, ou.asking_rent_basis, ou.asking_deposit, ou.available_from,
               ou.cabins, ou.meeting_rooms, true
          from public.office_units ou where ou.unit_id = v_unit;
      insert into public.unit_shapes (unit_id, floor_id, polygon, is_primary)
        values (v_new, v_floor, pt->0, true);
      new_u := new_u + 1;
      for k in 0 .. jsonb_array_length(f->5) - 1 loop
        insert into public.office_leases (unit_id, client_name, contact_name, contact_phone, contact_email,
                                          seats, start_date, end_date, lock_in_until, notice_period_days,
                                          notice_given_on, rent_amount, rent_basis, deposit_amount, notes)
          select v_new, l.client_name, l.contact_name, l.contact_phone, l.contact_email,
                 (pt->3->>k)::int, l.start_date, l.end_date, l.lock_in_until, l.notice_period_days,
                 l.notice_given_on, l.rent_amount, l.rent_basis, l.deposit_amount, l.notes
            from public.office_leases l where l.id = (f->5->k->>0)::uuid;
        new_l := new_l + 1;
      end loop;
    end loop;
  end loop;

  alter table public.units enable trigger units_guard_viewer;
  alter table public.office_units enable trigger office_units_c_guard_viewer;

  -- ── post-checks ────────────────────────────────────────────────────────────
  if new_u <> %(new_units)s or new_l <> %(new_leases)s then
    raise exception 'SPLIT FAILED: made % units / % leases, expected %(new_units)s / %(new_leases)s', new_u, new_l;
  end if;
  select count(*) into v_cnt from public.units u
   where u.floor_id in (select floor_id from public.units where id = any(v_ids));
  if v_cnt <> %(units_after)s then
    raise exception 'SPLIT FAILED: % units on the target floors, expected %(units_after)s', v_cnt;
  end if;
  select count(*) into v_cnt from public.office_leases l join public.units u on u.id = l.unit_id
   where u.floor_id in (select floor_id from public.units where id = any(v_ids));
  if v_cnt <> %(leases_after)s then
    raise exception 'SPLIT FAILED: % leases on the target floors, expected %(leases_after)s', v_cnt;
  end if;
  for f in select * from jsonb_array_elements(j->'f') loop
    if (select sum(u.area_sqft) from public.units u
          where u.floor_id = (select floor_id from public.units where id = (f->>0)::uuid)) <> (f->>2)::numeric
       or (select sum(ou.seat_capacity) from public.units u join public.office_units ou on ou.unit_id = u.id
            where u.floor_id = (select floor_id from public.units where id = (f->>0)::uuid))
          is distinct from (f->>3)::bigint then
      raise exception 'SPLIT FAILED: floor totals of %%… changed', f->>1;
    end if;
  end loop;
%(ending)s
end
$split$;
"""


def render_sql(pj, n_leases, new_units, new_leases, units_after, final_dry):
    from_input = json.load(open(os.path.join(HERE, 'split_live_input.json'), encoding='utf-8'))['exported_at']
    if final_dry:
        ending = ("  raise exception 'SPLIT DRY RUN OK: % new units, % new leases (payload md5 %)',\n"
                  "    new_u, new_l, md5(j_txt);")
        dry_note = '\n-- DRY RUN: ends with an exception, so the whole transaction rolls back.'
    else:
        ending = ("  raise notice 'SPLIT DONE: % new units, % new leases (payload md5 %)',\n"
                  "    new_u, new_l, md5(j_txt);")
        dry_note = ''
    vals = {
        'exported': from_input, 'dry_note': dry_note, 'payload': pj,
        'n_leases': n_leases, 'new_units': new_units, 'new_leases': new_leases,
        'units_after': units_after, 'leases_after': n_leases + new_leases, 'ending': ending,
    }
    # %(name)s are template slots; %% is a literal % (a lone % is a RAISE placeholder and stays)
    out = re.sub(r'%\((\w+)\)s', lambda m: str(vals[m.group(1)]), SQL)
    return out.replace('%%', '%')


if __name__ == '__main__':
    main()
