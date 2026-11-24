# Manyata demo — modelled unit split (shared spec for the three agents)

Owner decision (24 Nov 2026): map units in every lettable Manyata building, modelled by floor-plate size; the
current tenant keeps every part of its floor (leases split by seats), so today's occupancy picture and lease history
stay the same. No source has real unit layouts for these buildings (see
`../managed-office-docs/manyata-research/docs-findings.md` §4), so the split is MODELLED and must be labelled so.

## Scope

- Project `manyata-tech-park`, company `office-demo`. Inputs: `supabase/seed/manyata/buildings.csv`.
- **Target towers:** rows with `kind = tower` and an EMPTY `split` column (i.e. NOT `C4`, `D4`, `G3`, `L6`, which are
  already detailed) — 27 towers on live today, 287 units (exactly one whole-floor unit per floor), 265 leases.
- Amenity rows (`kind` ≠ `tower`) are untouched. The four detailed towers are untouched.

## The rule (all three implementations MUST produce identical results)

1. **Parts per floor** from that tower's `floor_plate_sqft` (CSV): `n = 1` if plate ≤ 40000 (or empty/0);
   `n = 2` if 40000 < plate ≤ 60000; `n = 3` if plate > 60000. The same `n` for every floor (level ≥ 0) of the tower.
   Basement levels (< 0) are untouched.
2. **Polygon.** Start from the floor's existing whole-floor unit polygon (floor-plan pixels). Let its bbox be
   `x0..x1, y0..y1`. If `(x1 − x0) ≥ (y1 − y0)` cut with VERTICAL lines at `x = x0 + k·(x1 − x0)/n` (k = 1..n−1) and
   order pieces left → right; otherwise cut with HORIZONTAL lines at `y = y0 + k·(y1 − y0)/n` and order top → bottom.
   Each piece = Sutherland–Hodgman clip of the polygon against the half-plane band `[cut_{k−1}, cut_k]` (keep the
   polygon's vertex order; output vertices in the order the clip produces them, starting from the clip of the first
   input vertex). Drop consecutive duplicate vertices (|Δ| < 1e-9). Round every coordinate to 1 decimal
   (`round(v, 1)`, half away from zero). A piece with < 3 vertices or area < 1e-6 is a defect: fail loudly.
3. **Area share** `share_i = area(piece_i) / Σ area(piece_j)` (shoelace on the ROUNDED pieces).
4. **Allocation** of any integer total `T` (area sq ft, seat capacity, lease seats) over the parts: largest remainder —
   `base_i = floor(T·share_i)`, then hand out `T − Σ base_i` one each to the parts with the largest fractional parts,
   ties to the LOWER part index. `null` totals stay `null` on every part.
   - `area_sqft_i` = allocation of the whole-floor unit's current `units.area_sqft` (integer; all Manyata areas are
     typed and whole numbers). Every part has `office_units.area_is_typed = true`.
   - `seat_capacity_i` = allocation of the unit's `seat_capacity`.
   - For EACH lease on the unit (current or not): `seats_i` = allocation of that lease's `seats`; then, if any
     `seats_i > seat_capacity_i` (only possible when both are non-null), move the excess one seat at a time to the
     lowest-index part with spare capacity. Lease rows on parts with `seats_i = 0` are still created (same client).
5. **Names.** Part 1 keeps the existing unit and its number `CODE-FF01`; parts 2..n are NEW units numbered
   `CODE-FF02`, `CODE-FF03` (same `CODE-FF` prefix as part 1; the NN is two digits).
6. **Unit fields.** `unit_type = part_floor` on every part when n > 1 (unchanged `whole_floor` when n = 1). New parts
   copy from part 1: `office_status`, `fit_out`, `asking_rent`, `asking_rent_basis`, `asking_deposit`,
   `available_from`, `cabins`, `meeting_rooms`. Status is never changed.
7. **Leases.** The existing lease row(s) stay on part 1 with seats reduced to `seats_1`. For parts 2..n, a COPY of every
   lease of the whole-floor unit: all columns except `id`, `unit_id`, `seats`, `created_at`, `updated_at` (so the
   client, dates, lock-in, notice, rent, deposit and notes — incl. "Illustrative demo terms — not the actual lease." —
   are identical), with `seats = seats_i`.
8. Floors where n = 1 are left exactly as they are.

## Live transform constraints (agent B)

- One DO block, run as `postgres` via the Supabase MCP `execute_sql`, in ONE transaction. Abort (raise) before any
  change if any target floor already has more than one unit (idempotency) or the target counts differ from
  27 towers / 287 units.
- Triggers that refuse writes without a signed-in caller must be switched off and back on INSIDE the block:
  `alter table public.units disable trigger units_guard_viewer;` and
  `alter table public.office_units disable trigger office_units_c_guard_viewer;` (re-enable both at the end).
- Order per floor: reduce the existing lease seats FIRST, then lower part 1's `seat_capacity` (a trigger refuses
  capacity below the seats let), then update part 1's shape / area / unit_type, then insert the new parts (`units`
  with `number = identifier = CODE-FF0k`, `area_sqft`; `office_units`; `unit_shapes` with `is_primary = true` on the
  same floor) and their leases (the seat-check trigger runs on each).
- Leave `units.identifier` to the database trigger (pattern `{number}`); pass the same value as `number`.

## Expected-result file (agent A writes it; agent C reads it)

`supabase/seed/manyata/split_expected.json`:

```json
{
  "rule": "manyata-unit-split v1 (docs/superpowers/specs/2026-11-24-manyata-unit-split.md)",
  "towers": 27,
  "units": [
    {
      "number": "C1-0101", "code": "C1", "level": 1, "part": 1, "parts": 3,
      "polygon": [[0.0, 0.0], [12.3, 0.0], [12.3, 45.6], [0.0, 45.6]],
      "area_sqft": 20667, "seat_capacity": 207,
      "office_status": "occupied", "unit_type": "part_floor",
      "leases": [ { "client_name": "Cognizant", "seats": 207 } ]
    }
  ]
}
```

Covers EVERY unit of the 27 target towers after the split (n = 1 floors included, `parts: 1`), sorted by `number`.
Lease lists are sorted by `client_name`, then `seats`.

## Labelling

The seed header and `docs/managed-office/` must say that units in all but the four detailed towers are a modelled split
by floor-plate size, not a survey.

## Comparison tolerances (agent C)

Live floor polygons can differ from a fresh seed's by ≤ 0.1 px per vertex (a Phase 2 in-place stretch rounded twice).
So the live-vs-expected comparison allows: polygon vertices ±0.25 px (same vertex count and order), per-part
`area_sqft`, `seat_capacity` and lease `seats` ±1. These MUST be exact: names and part counts, status, unit type,
typed flag, client names per unit, and every per-floor TOTAL (area, capacity, seats per client), which must equal the
whole-floor unit's values before the split.
