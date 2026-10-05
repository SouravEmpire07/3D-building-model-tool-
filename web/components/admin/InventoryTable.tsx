'use client';

import { memo, useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { STATUS_COLOR, STATUS_LABEL, UNIT_STATUSES } from '@/types/db';
import type { Project, Unit, UnitStatus } from '@/types/db';
import { inr } from '@/lib/format';
import UnitBulkEdit, { type BulkResult } from './UnitBulkEdit';

export interface BuildingLite { id: string; name: string }
export interface FloorLite { id: string; building_id: string; level: number; label: string }

interface Props {
  project: Project;
  units: Unit[];
  buildings: BuildingLite[];
  floors: FloorLite[];
  /** rank >= CAN_WRITE_RANK. A viewer still gets bulk status, and nothing else. */
  canEdit: boolean;
}

type SortKey =
  | 'identifier' | 'building' | 'floor' | 'type' | 'beds'
  | 'area' | 'facing' | 'rate' | 'price' | 'status';

const NONE = '__none__';   // "has no building / floor / type" — not a real id
const STATUS_ORDER: Record<UnitStatus, number> = {
  available: 0, negotiation: 1, booked: 2, sold: 3, blocked: 4,
};

/**
 * Every unit in one project, flat, filterable and multi-selectable.
 *
 * The floor-by-floor editor is right for one unit; a team repricing a tier or
 * marking a bank of flats sold needs the whole project at once, which is what
 * this is. Units with no building and no floor — the plotted case — are first
 * class here: they simply show a dash and are selected and edited like any
 * other row.
 *
 * Performance shape: rows are memoised and take only primitives plus the unit
 * object, the search box feeds a deferred value so typing never blocks on a
 * 500-row re-filter, and the row callback is stable across renders (it reads
 * the current order through a ref) so an unchanged row really does bail out.
 */
export default function InventoryTable({ project, units, buildings, floors, canEdit }: Props) {
  const router = useRouter();

  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const [buildingId, setBuildingId] = useState('');
  const [floorId, setFloorId] = useState('');
  const [status, setStatus] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'building', dir: 'asc',
  });

  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const buildingName = useMemo(
    () => new Map(buildings.map((b) => [b.id, b.name])), [buildings],
  );
  const floorById = useMemo(
    () => new Map(floors.map((f) => [f.id, f])), [floors],
  );
  const typeOptions = useMemo(() => {
    const s = new Set<string>();
    units.forEach((u) => { if (u.type_label) s.add(u.type_label); });
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [units]);

  // Floors offered in the filter follow the chosen building, so a 6-tower
  // project doesn't present 180 indistinguishable "5" entries.
  const floorOptions = useMemo(() => {
    const list = buildingId === NONE
      ? []                                  // a unit with no building has no floor either
      : buildingId
        ? floors.filter((f) => f.building_id === buildingId)
        : floors;
    return [...list].sort((a, b) =>
      (buildingName.get(a.building_id) ?? '').localeCompare(buildingName.get(b.building_id) ?? '')
      || a.level - b.level);
  }, [floors, buildingId, buildingName]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const out = units.filter((u) => {
      if (buildingId === NONE ? u.building_id !== null : buildingId && u.building_id !== buildingId) return false;
      if (floorId === NONE ? u.floor_id !== null : floorId && u.floor_id !== floorId) return false;
      if (status && u.status !== status) return false;
      if (typeFilter === NONE ? u.type_label != null : typeFilter && u.type_label !== typeFilter) return false;
      if (needle) {
        const hay = `${u.identifier} ${u.number} ${u.type_label ?? ''} ${u.facing ?? ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    const dir = sort.dir === 'asc' ? 1 : -1;
    const ident = (a: Unit, b: Unit) =>
      a.identifier.localeCompare(b.identifier, undefined, { numeric: true });
    // Nulls always sort to the end regardless of direction: a blank is not a
    // small value, and burying the unpriced rows at the top of a desc sort
    // would read as "these are the cheapest".
    const num = (a: number | null, b: number | null) =>
      a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : (a - b) * dir;
    const str = (a: string | null, b: string | null) =>
      !a && !b ? 0 : !a ? 1 : !b ? -1 : a.localeCompare(b, undefined, { numeric: true }) * dir;

    const level = (u: Unit) => (u.floor_id ? floorById.get(u.floor_id)?.level ?? null : null);

    out.sort((a, b) => {
      switch (sort.key) {
        case 'building': {
          const c = str(a.building_id ? buildingName.get(a.building_id) ?? null : null,
                        b.building_id ? buildingName.get(b.building_id) ?? null : null);
          if (c) return c;
          const l = num(level(a), level(b));
          return l || ident(a, b);
        }
        case 'floor': {
          const l = num(level(a), level(b));
          return l || ident(a, b);
        }
        case 'type':   return str(a.type_label, b.type_label) || ident(a, b);
        case 'beds':   return num(a.bedrooms, b.bedrooms) || ident(a, b);
        case 'area':   return num(Number(a.area_sqft), Number(b.area_sqft)) || ident(a, b);
        case 'facing': return str(a.facing, b.facing) || ident(a, b);
        case 'rate':   return num(a.rate_override, b.rate_override) || ident(a, b);
        case 'price':  return num(Number(a.total_price), Number(b.total_price)) || ident(a, b);
        case 'status':
          return (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]) * dir || ident(a, b);
        default:
          return ident(a, b) * dir;
      }
    });
    return out;
  }, [units, query, buildingId, floorId, status, typeFilter, sort, buildingName, floorById]);

  // The row callback must not change identity on every keystroke, so it reads
  // the current order — and the current selection — through refs.
  const orderRef = useRef<Unit[]>(filtered);
  orderRef.current = filtered;
  const anchorRef = useRef<string | null>(null);

  const toggleRow = useCallback((id: string, shift: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const order = orderRef.current;
      const anchor = anchorRef.current;
      if (shift && anchor && anchor !== id) {
        const from = order.findIndex((u) => u.id === anchor);
        const to = order.findIndex((u) => u.id === id);
        if (from >= 0 && to >= 0) {
          const [lo, hi] = from < to ? [from, to] : [to, from];
          for (let i = lo; i <= hi; i += 1) next.add(order[i].id);
          return next;
        }
      }
      if (next.has(id)) next.delete(id); else next.add(id);
      anchorRef.current = id;
      return next;
    });
  }, []);

  const allFilteredSelected = filtered.length > 0 && filtered.every((u) => selected.has(u.id));

  function toggleAll() {
    setSelected((prev) => {
      if (allFilteredSelected) {
        const next = new Set(prev);
        filtered.forEach((u) => next.delete(u.id));
        return next;
      }
      const next = new Set(prev);
      filtered.forEach((u) => next.add(u.id));
      return next;
    });
    anchorRef.current = null;
  }

  function sortBy(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  }

  // Taken from every unit, not just the visible ones: a selection made before
  // narrowing the filter is still a selection, and dropping the rows that
  // scrolled out of the filter would silently write to fewer units than the
  // bar and the confirm step both promise.
  const selectedUnits = useMemo(
    () => units
      .filter((u) => selected.has(u.id))
      .sort((a, b) => a.identifier.localeCompare(b.identifier, undefined, { numeric: true })),
    [units, selected],
  );
  const hiddenSelected = selected.size - filtered.reduce(
    (n, u) => n + (selected.has(u.id) ? 1 : 0), 0,
  );

  const tally = useMemo(() => {
    const t: Record<string, number> = {};
    filtered.forEach((u) => { t[u.status] = (t[u.status] ?? 0) + 1; });
    return t;
  }, [filtered]);

  const filtersOn = Boolean(query.trim() || buildingId || floorId || status || typeFilter);

  function clearFilters() {
    setQ(''); setBuildingId(''); setFloorId(''); setStatus(''); setTypeFilter('');
  }

  function onApplied(result: BulkResult) {
    setEditing(false);
    setNote(
      result.failures.length
        ? `${result.updated} updated · ${result.failures.length} refused`
        : `${result.updated} unit${result.updated === 1 ? '' : 's'} updated`,
    );
    router.refresh();
  }

  return (
    // h-full, not h-dvh: the admin shell already subtracts its nav and the
    // acting-as bar, so h-dvh would hang the last rows below the fold.
    <div className="flex h-full min-w-0 flex-col">
      <header className="shrink-0 border-b border-[color:var(--color-line)] bg-white px-4 pb-3 pt-4 sm:px-7 sm:pt-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <nav className="text-[12.5px]">
              <Link href={`/admin/projects/${project.id}`}
                    className="text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]">
                ← {project.name}
              </Link>
            </nav>
            <h1 className="mt-1 text-[21px] font-bold tracking-tight">Inventory</h1>
          </div>
          <div className="flex items-center gap-4">
            {note && (
              <span className="text-[12.5px] font-medium text-[color:var(--color-accent)]">{note}</span>
            )}
            <p className="mono text-[12.5px] text-[color:var(--color-muted)]">
              {filtered.length === units.length
                ? `${units.length} units`
                : `${filtered.length} of ${units.length} units`}
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            className="field w-full sm:w-[210px]"
            placeholder="Search identifier, type, facing"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {buildings.length > 0 && (
            <select className="field w-auto max-w-full" value={buildingId}
                    onChange={(e) => { setBuildingId(e.target.value); setFloorId(''); }}>
              <option value="">All buildings</option>
              {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              <option value={NONE}>No building</option>
            </select>
          )}
          {floors.length > 0 && (
            <select className="field w-auto max-w-full" value={floorId}
                    onChange={(e) => setFloorId(e.target.value)}>
              <option value="">All floors</option>
              {floorOptions.map((f) => (
                <option key={f.id} value={f.id}>
                  {buildingName.get(f.building_id) ?? '—'} · {f.label}
                </option>
              ))}
              <option value={NONE}>No floor</option>
            </select>
          )}
          <select className="field w-auto max-w-full" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>
            {UNIT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          {typeOptions.length > 0 && (
            <select className="field w-auto max-w-full" value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">Any type</option>
              {typeOptions.map((t) => <option key={t} value={t}>{t}</option>)}
              <option value={NONE}>No type</option>
            </select>
          )}
          {filtersOn && (
            <button type="button" onClick={clearFilters}
                    className="text-[12.5px] font-medium text-[color:var(--color-muted)] underline hover:text-[color:var(--color-ink)]">
              Clear filters
            </button>
          )}

          <span className="flex items-center gap-2.5 sm:ml-auto">
            {UNIT_STATUSES.filter((s) => tally[s]).map((s) => (
              <span key={s} className="mono flex items-center gap-1 text-[11.5px] text-[color:var(--color-muted)]">
                <i className="inline-block h-2 w-2 rounded-[2px]" style={{ background: STATUS_COLOR[s] }} />
                {tally[s]}
              </span>
            ))}
          </span>
        </div>
      </header>

      <div className="min-h-0 min-w-0 flex-1 overflow-auto">
        {units.length === 0 ? (
          <div className="mx-auto mt-16 max-w-md px-7 text-center">
            <p className="text-[15px] font-semibold">No units yet</p>
            <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">
              Add buildings and floors on the project page, then generate units — they all
              land here.
            </p>
            <Link href={`/admin/projects/${project.id}`} className="btn mt-5">Open the project</Link>
          </div>
        ) : (
          <table className="w-full min-w-[1020px] border-collapse text-left">
            <thead>
              <tr className="bg-[color:var(--color-paper)]">
                <Th sticky className="w-9 pl-7">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = !allFilteredSelected && filtered.some((u) => selected.has(u.id));
                    }}
                    onChange={toggleAll}
                    aria-label="Select every matching unit"
                  />
                </Th>
                <Th sticky sortKey="identifier" sort={sort} onSort={sortBy}>Unit</Th>
                <Th sticky sortKey="building" sort={sort} onSort={sortBy}>Building</Th>
                <Th sticky sortKey="floor" sort={sort} onSort={sortBy}>Floor</Th>
                <Th sticky sortKey="type" sort={sort} onSort={sortBy}>Type</Th>
                <Th sticky sortKey="beds" sort={sort} onSort={sortBy} align="right">Beds</Th>
                <Th sticky sortKey="area" sort={sort} onSort={sortBy} align="right">Area ft²</Th>
                <Th sticky sortKey="facing" sort={sort} onSort={sortBy}>Facing</Th>
                <Th sticky sortKey="rate" sort={sort} onSort={sortBy} align="right">Rate</Th>
                <Th sticky sortKey="price" sort={sort} onSort={sortBy} align="right">Price</Th>
                <Th sticky sortKey="status" sort={sort} onSort={sortBy} className="pr-7">Status</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-7 py-12 text-center text-[13.5px] text-[color:var(--color-muted)]">
                    Nothing matches these filters.
                  </td>
                </tr>
              ) : filtered.map((u) => (
                <Row
                  key={u.id}
                  unit={u}
                  selected={selected.has(u.id)}
                  building={u.building_id ? buildingName.get(u.building_id) ?? null : null}
                  floor={u.floor_id ? floorById.get(u.floor_id)?.label ?? null : null}
                  onSelect={toggleRow}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selected.size > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[color:var(--color-line)] bg-white px-7 py-3">
          <span className="text-[13.5px] font-semibold">
            {selected.size} selected
          </span>
          {hiddenSelected > 0 && (
            <span className="text-[12px] text-[color:var(--color-muted)]">
              {hiddenSelected} hidden by the current filters — still included, and listed
              before anything is written.
            </span>
          )}
          <button type="button"
                  onClick={() => { setSelected(new Set()); anchorRef.current = null; }}
                  className="text-[12.5px] font-medium text-[color:var(--color-muted)] underline hover:text-[color:var(--color-ink)]">
            Clear selection
          </button>
          <span className="ml-auto flex items-center gap-2">
            <span className="text-[12px] text-[color:var(--color-muted)]">
              Shift-click to take a range
            </span>
            <button type="button" className="btn"
                    onClick={() => { setNote(null); setEditing(true); }}>
              {canEdit ? 'Bulk edit' : 'Set status'}
            </button>
          </span>
        </div>
      )}

      {editing && selectedUnits.length > 0 && (
        <UnitBulkEdit
          units={selectedUnits}
          canEdit={canEdit}
          onClose={() => setEditing(false)}
          onApplied={onApplied}
        />
      )}
    </div>
  );
}

const Row = memo(function Row({
  unit, selected, building, floor, onSelect,
}: {
  unit: Unit;
  selected: boolean;
  building: string | null;
  floor: string | null;
  onSelect: (id: string, shift: boolean) => void;
}) {
  return (
    <tr
      onClick={(e) => onSelect(unit.id, e.shiftKey)}
      className={`cursor-pointer border-b border-[color:var(--color-line-soft)] text-[12.5px] select-none ${
        selected ? 'bg-[color:var(--color-accent-bg)]' : 'bg-white hover:bg-[color:var(--color-paper)]'}`}
    >
      <td className="py-1.5 pl-7">
        <input type="checkbox" checked={selected} readOnly tabIndex={-1}
               aria-label={`Select ${unit.identifier}`} />
      </td>
      <td className="mono py-1.5 pr-3 font-semibold">{unit.identifier}</td>
      <td className="py-1.5 pr-3 text-[color:var(--color-muted)]">{building ?? '—'}</td>
      <td className="mono py-1.5 pr-3 text-[color:var(--color-muted)]">{floor ?? '—'}</td>
      <td className="py-1.5 pr-3">{unit.type_label ?? '—'}</td>
      <td className="mono py-1.5 pr-3 text-right">{unit.bedrooms ?? '—'}</td>
      <td className="mono py-1.5 pr-3 text-right">
        {Number(unit.area_sqft).toLocaleString('en-IN')}
      </td>
      <td className="py-1.5 pr-3 text-[color:var(--color-muted)]">{unit.facing ?? '—'}</td>
      <td className="mono py-1.5 pr-3 text-right">
        {unit.rate_override == null
          ? <span className="text-[color:var(--color-faint)]">auto</span>
          : Number(unit.rate_override).toLocaleString('en-IN')}
      </td>
      <td className="mono py-1.5 pr-3 text-right font-medium">{inr(unit.total_price)}</td>
      <td className="py-1.5 pr-7">
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2 w-2 shrink-0 rounded-[2px]"
             style={{ background: STATUS_COLOR[unit.status] }} />
          <span className="text-[12px]">{STATUS_LABEL[unit.status]}</span>
        </span>
      </td>
    </tr>
  );
});

function Th({
  children, sortKey, sort, onSort, align = 'left', sticky, className = '',
}: {
  children: React.ReactNode;
  sortKey?: SortKey;
  sort?: { key: SortKey; dir: 'asc' | 'desc' };
  onSort?: (k: SortKey) => void;
  align?: 'left' | 'right';
  sticky?: boolean;
  className?: string;
}) {
  const active = sortKey && sort?.key === sortKey;
  return (
    <th
      scope="col"
      className={`${sticky ? 'sticky top-0 z-10' : ''} border-b border-[color:var(--color-line)] bg-[color:var(--color-paper)] py-2 pr-3 ${
        align === 'right' ? 'text-right' : 'text-left'} ${className}`}
    >
      {sortKey && onSort ? (
        <button type="button" onClick={() => onSort(sortKey)}
                className="hd cursor-pointer hover:text-[color:var(--color-ink)]">
          {children}
          <span className="ml-1 inline-block w-2 text-[color:var(--color-accent)]">
            {active ? (sort!.dir === 'asc' ? '▲' : '▼') : ''}
          </span>
        </button>
      ) : (
        <span className="hd">{children}</span>
      )}
    </th>
  );
}
