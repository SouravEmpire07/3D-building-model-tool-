import { describe, expect, it } from 'vitest';
import type { Scene } from './scene';
import { back, COMPOUND, crumbs, escapeKeepsCard, selectFloor, selectTower, selectUnit, viewForTower, viewForUnit, type View } from './view-state';

const scene = {
  name: 'Manyata Tech Park',
  site: [],
  towers: [{
    id: 't1', name: 'Teak', blockName: 'Parcel G', ring: [], height: 44, floorH: 4,
    floors: [{ id: 'f3', level: 3, label: '3', z: 16, tally: { available: 0, reserved: 0, occupied: 0, notice: 0, blocked: 0, total: 0 },
      units: [{ id: 'u1', identifier: 'G3-0301' }] }],
  }],
} as unknown as Scene;

const unitView: View = { kind: 'unit', towerId: 't1', floorId: 'f3', unitId: 'u1' };

describe('view state', () => {
  it('steps back one level at a time', () => {
    const floor = back(unitView);
    expect(floor).toEqual({ kind: 'floor', towerId: 't1', floorId: 'f3' });
    const tower = back(floor);
    expect(tower).toEqual({ kind: 'tower', towerId: 't1' });
    expect(back(tower)).toEqual(COMPOUND);
  });

  it('back from compound stays at compound', () => {
    expect(back(COMPOUND)).toEqual(COMPOUND);
  });

  it('only selects a unit from a floor or unit view', () => {
    const tower = selectTower(COMPOUND, 't1');
    expect(selectUnit(tower, 'u1')).toBe(tower);
    const floor = selectFloor(tower, 't1', 'f3');
    expect(selectUnit(floor, 'u1')).toEqual(unitView);
  });

  it('builds a breadcrumb down to the unit', () => {
    const c = crumbs(unitView, scene);
    expect(c.map((x) => x.label)).toEqual(['Manyata Tech Park', 'Teak', 'Floor 3', 'G3-0301']);
    expect(c[3].current).toBe(true);
    expect(c[0].current).toBe(false);
  });

  it('jump to compound clears tower floor and unit', () => {
    expect(crumbs(unitView, scene)[0].target).toEqual({ kind: 'compound' });
  });
});

describe('viewForUnit (deep link)', () => {
  it('finds the tower and floor of a unit in the scene', () =>
    expect(viewForUnit(scene, 'u1')).toEqual(unitView));
  it('returns null for a unit that is not in the scene', () =>
    expect(viewForUnit(scene, 'nope')).toBeNull());
  it('returns null for an empty id', () =>
    expect(viewForUnit(scene, '')).toBeNull());
});

describe('viewForTower (deep link from View in Map)', () => {
  it('opens a tower that is in the scene', () =>
    expect(viewForTower(scene, 't1')).toEqual({ kind: 'tower', towerId: 't1' }));
  it('returns null for a tower that is not in the scene (deleted, or another project)', () =>
    expect(viewForTower(scene, 'nope')).toBeNull());
  it('returns null for an empty id', () =>
    expect(viewForTower(scene, '')).toBeNull());
});

describe('escapeKeepsCard', () => {
  const el = (tagName: string, inForm = false) => ({ tagName, closest: (s: string) => (inForm && s === 'form' ? {} : null) });
  it('keeps the card for typing fields', () => {
    for (const t of ['INPUT', 'TEXTAREA', 'SELECT']) expect(escapeKeepsCard(el(t))).toBe(true);
  });
  it("keeps the card when focus is on a button inside the enquiry form", () =>
    expect(escapeKeepsCard(el('BUTTON', true))).toBe(true));
  it('goes back when focus is elsewhere', () => {
    expect(escapeKeepsCard(el('BUTTON'))).toBe(false);
    expect(escapeKeepsCard(el('BODY'))).toBe(false);
    expect(escapeKeepsCard(null)).toBe(false);
  });
});
