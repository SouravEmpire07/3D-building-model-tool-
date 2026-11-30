import { describe, expect, it } from 'vitest';
import { bbox, polygonArea, type Pt } from './geometry';
import { nextUnitNumber, outlineToPlan, splitFloor, unitName, unitNumberPart } from './units';

const size = (p: Pt[]) => { const b = bbox(p); return [Math.round(b.x1 - b.x0), Math.round(b.y1 - b.y0)]; };

describe('unit names', () => {
  it('builds CODE-FFNN names', () => {
    expect(unitName('T1', 3, '01')).toBe('T1-0301');
    expect(unitName('t1', 0, '01')).toBe('T1-0001');
    expect(unitName('T1', -1, '01')).toBe('T1-B101');
  });

  it('picks the smallest free number on the floor', () => {
    expect(nextUnitNumber(['T1-0301', 'T1-0302'], 'T1', 3)).toBe('03');
    expect(nextUnitNumber(['T1-0302'], 'T1', 3)).toBe('01');
    expect(nextUnitNumber(['T1-0401'], 'T1', 3)).toBe('01');
  });
});

describe('floor plans', () => {
  it('maps a floor outline in site pixels onto its plan', () => {
    const ring: Pt[] = [[100, 50], [300, 50], [300, 350], [100, 350]];
    expect(outlineToPlan(ring, 200, 300)).toEqual([[0, 0], [200, 0], [200, 300], [0, 300]]);
  });

  it('splits across the longer side into equal parts', () => {
    const wide: Pt[] = [[0, 0], [300, 0], [300, 100], [0, 100]];
    const parts = splitFloor(wide, 3);
    expect(parts.map(size)).toEqual([[100, 100], [100, 100], [100, 100]]);
    const tall: Pt[] = [[0, 0], [100, 0], [100, 300], [0, 300]];
    const halves = splitFloor(tall, 2);
    expect(halves.map(size)).toEqual([[100, 150], [100, 150]]);
    expect(halves.reduce((s, p) => s + polygonArea(p), 0)).toBeCloseTo(30000, 6);
  });
});

describe('unit names on tall towers and deep basements (review fix)', () => {
  it('keeps every digit of the floor: level 100 is "100", not "10" (no clash with level 10)', () => {
    expect(unitName('C4', 100, '01')).toBe('C4-10001');
    expect(unitName('C4', 10, '01')).toBe('C4-1001');
  });
  it('reads the unit number back from a name for any floor code length', () => {
    expect(unitNumberPart('C4-0305', 'c4', 3)).toBe('05');
    expect(unitNumberPart('C4-10001', 'C4', 100)).toBe('01');
    expect(unitNumberPart('C4-B1001', 'C4', -10)).toBe('01');
    expect(unitNumberPart('C4-03A', 'C4', 3)).toBe('A');
  });
  it('falls back to the text after the last floor digits when the name has another tower code', () => {
    expect(unitNumberPart('X9-0302', 'C4', 3)).toBe('02');
  });
});
