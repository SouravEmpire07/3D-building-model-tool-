import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import type { SceneFloor, SceneTower } from './scene';
import { slabsOf } from './slabs';

const sq = (s: number): Pt[] => [[0, 0], [s, 0], [s, s], [0, s]];
const fl = (id: string, z0: number, z: number, ring: Pt[]): SceneFloor =>
  ({ id, level: 0, label: id, z0, z, ring, units: [], tally: { total: 0, available: 0, reserved: 0, occupied: 0, notice: 0, blocked: 0 } } as unknown as SceneFloor);
const tower = (floors: SceneFloor[]): SceneTower =>
  ({ id: 't', name: 'T', blockName: null, ring: sq(20), height: floors.at(-1)!.z, floorH: 4, floors });

describe('slabsOf', () => {
  it('merges a uniform tower into one slab', () => {
    const s = slabsOf(tower([fl('a', 0, 4, sq(20)), fl('b', 4, 8, sq(20)), fl('c', 8, 12, sq(20))]));
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ z0: 0, z1: 12, floorIds: ['a', 'b', 'c'] });
  });

  it('splits a podium and a tower above it', () => {
    const s = slabsOf(tower([fl('a', 0, 5, sq(40)), fl('b', 5, 10, sq(40)), fl('c', 10, 14, sq(20)), fl('d', 14, 18, sq(20))]));
    expect(s.map((x) => [x.z0, x.z1, x.floorIds.length])).toEqual([[0, 10, 2], [10, 18, 2]]);
  });

  it('gives no slabs for a tower without floors', () => {
    expect(slabsOf({ ...tower([fl('a', 0, 4, sq(1))]), floors: [] })).toEqual([]);
  });
});
