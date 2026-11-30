import { describe, expect, it } from 'vitest';
import type { Scene, SceneFloor, SceneUnit } from './scene';
import { floorTally } from './status';
import { applyLiveStatus, isRejoin, parseLiveRow } from './live-status';
import type { OfficeStatus } from '@/types/office';

const unit = (id: string, status: OfficeStatus) => ({ id, identifier: id, status }) as unknown as SceneUnit;
const floor = (id: string, units: SceneUnit[]) =>
  ({ id, level: 0, label: 'G', units, tally: floorTally(units.map((u) => u.status)) }) as unknown as SceneFloor;
const scene = (): Scene => ({
  name: 'Park', origin: [0, 0], site: [], roads: [], trees: [], roadsSource: null,
  towers: [{ id: 't1', name: 'T1', blockName: null, ring: [], height: 8, floorH: 4,
    floors: [floor('f0', [unit('u1', 'available'), unit('u2', 'available')]), floor('f1', [unit('u3', 'occupied')])] }],
});

describe('parseLiveRow', () => {
  it('reads a status change for this project', () =>
    expect(parseLiveRow({ unit_id: 'u1', project_id: 'p1', office_status: 'occupied' }, 'p1')).toEqual({ unitId: 'u1', status: 'occupied' }));
  it('ignores a row of another project', () =>
    expect(parseLiveRow({ unit_id: 'u1', project_id: 'p2', office_status: 'occupied' }, 'p1')).toBeNull());
  it('ignores an unknown status', () =>
    expect(parseLiveRow({ unit_id: 'u1', project_id: 'p1', office_status: 'sold' }, 'p1')).toBeNull());
  it('ignores a row without a unit id', () =>
    expect(parseLiveRow({ project_id: 'p1', office_status: 'occupied' }, 'p1')).toBeNull());
  it('ignores a missing row', () => {
    expect(parseLiveRow(null, 'p1')).toBeNull();
    expect(parseLiveRow('x', 'p1')).toBeNull();
  });
});

describe('applyLiveStatus', () => {
  it("changes the unit's status and recounts its floor", () => {
    const s = scene();
    const out = applyLiveStatus(s, { u1: 'occupied' });
    const f0 = out.towers[0].floors[0];
    expect(f0.units[0].status).toBe('occupied');
    expect(f0.tally).toMatchObject({ available: 1, occupied: 1, total: 2 });
    expect(out.towers[0].floors[1]).toBe(s.towers[0].floors[1]);
  });
  it('ignores a unit that is not in the scene', () => {
    const s = scene();
    expect(applyLiveStatus(s, { gone: 'occupied' })).toBe(s);
  });
  it('returns the same scene when nothing changes', () => {
    const s = scene();
    expect(applyLiveStatus(s, {})).toBe(s);
    expect(applyLiveStatus(s, { u3: 'occupied' })).toBe(s);
  });
});

describe('isRejoin', () => {
  it('is false for the first successful join', () => expect(isRejoin('SUBSCRIBED', false)).toBe(false));
  it('is true for a later successful join (the connection dropped and came back)', () => expect(isRejoin('SUBSCRIBED', true)).toBe(true));
  it('is false for any other channel status', () => {
    for (const s of ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']) expect(isRejoin(s, true)).toBe(false);
  });
});
