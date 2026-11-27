import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import { reduce, initialEditor } from './editor-state';
import { growSpace, parsePreset, sameProportions, sharedOutline, tapSelection, unitsTowerOnOpen } from './editor-rules';

const sq = (s: number): Pt[] => [[0, 0], [s, 0], [s, s], [0, s]];

describe('editor rules (Phase 3 review fixes)', () => {
  it('accepts a replacement image of the same proportions and refuses another', () => {
    expect(sameProportions(1200, 800, 600, 400)).toBe(true);
    expect(sameProportions(1200, 800, 1203, 800)).toBe(true);
    expect(sameProportions(1200, 800, 1200, 900)).toBe(false);
  });

  it('keeps the edit when a tap hits nothing or the shape being edited', () => {
    expect(tapSelection({ editing: true, hit: null, selected: 't1' })).toBe('keep');
    expect(tapSelection({ editing: true, hit: 't2', selected: 't1' })).toBe('t2');
    expect(tapSelection({ editing: false, hit: null, selected: 't1' })).toBeNull();
  });

  it("offers a range's shared outline, the base when none has its own, and nothing when they differ", () => {
    const base = sq(40);
    expect(sharedOutline([{ outline: sq(20) }, { outline: sq(20) }], base)).toEqual(sq(20));
    expect(sharedOutline([{ outline: null }, { outline: null }], base)).toEqual(base);
    expect(sharedOutline([{ outline: sq(20) }, { outline: null }], base)).toBeNull();
    expect(sharedOutline([], base)).toBeNull();
  });

  it('reads typed preset numbers, decimals and negative angles included', () => {
    expect(parsePreset({ shape: 'rect', w: '12.5', d: '30', armW: '8', armD: '10', angle: '-15' }))
      .toEqual({ shape: 'rect', w: 12.5, d: 30, armW: 8, armD: 10, angle: -15 });
    expect(parsePreset({ shape: 'rect', w: '', d: '30', armW: '8', armD: '10', angle: '0' }))
      .toBe('Type a width and depth greater than zero.');
  });

  it('only grows the pad space, so saves do not reset the zoom', () => {
    expect(growSpace({ w: 500, h: 400 }, { w: 450, h: 420 })).toEqual({ w: 500, h: 420 });
    expect(growSpace(null, { w: 450, h: 420 })).toEqual({ w: 450, h: 420 });
  });

  it('drops a tool that is not allowed here back to select', () => {
    const moving = reduce(initialEditor(), { type: 'tool', tool: 'moveAll' });
    expect(reduce(moving, { type: 'restrict', allowed: ['select', 'rectangle'] }).tool).toBe('select');
    const tracing = reduce(initialEditor(), { type: 'tool', tool: 'trace' });
    expect(reduce(tracing, { type: 'restrict', allowed: ['select', 'trace'] })).toBe(tracing);
  });
});

describe('unitsTowerOnOpen (which tower the Units tab starts on)', () => {
  const towers = ['t1', 't2'];
  it('keeps the tower already chosen on the Units tab', () =>
    expect(unitsTowerOnOpen('t2', 't1', towers)).toBe('t2'));
  it('starts on the tower selected on the pad when none is chosen yet', () =>
    expect(unitsTowerOnOpen(null, 't1', towers)).toBe('t1'));
  it('starts on the only tower when there is just one', () =>
    expect(unitsTowerOnOpen(null, null, ['t1'])).toBe('t1'));
  it('stays empty when nothing is selected and there are several towers', () =>
    expect(unitsTowerOnOpen(null, null, towers)).toBeNull());
  it('ignores a selection or choice that no longer exists', () => {
    expect(unitsTowerOnOpen(null, 'gone', towers)).toBeNull();
    expect(unitsTowerOnOpen('gone', 't1', towers)).toBe('t1');
  });
});
