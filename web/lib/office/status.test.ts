import { describe, expect, it } from 'vitest';
import { STATUS_COLOR } from '@/types/db';
import {
  OFFICE_STATUSES,
  OFFICE_STATUS_COLOR,
  OFFICE_STATUS_HATCHED,
  OFFICE_TO_UNIT_STATUS,
} from './status';

describe('office status', () => {
  it('maps every office status to the residential status 05 specifies', () => {
    expect(OFFICE_TO_UNIT_STATUS).toEqual({
      available: 'available',
      reserved: 'negotiation',
      occupied: 'booked',
      notice: 'booked',
      blocked: 'blocked',
    });
  });

  it('uses the locked palette', () => {
    for (const s of OFFICE_STATUSES) {
      expect(OFFICE_STATUS_COLOR[s]).toBe(STATUS_COLOR[OFFICE_TO_UNIT_STATUS[s]]);
    }
  });

  it('hatches notice only', () => {
    expect(OFFICE_STATUSES.filter((s) => OFFICE_STATUS_HATCHED[s])).toEqual(['notice']);
  });
});

describe('floor tallies', () => {
  it('counts statuses on a floor', async () => {
    const { floorTally } = await import('./status');
    const t = floorTally(['available', 'occupied', 'notice']);
    expect(t).toMatchObject({ available: 1, occupied: 1, notice: 1, reserved: 0, blocked: 0, total: 3 });
  });

  it('tints a floor by how much is available', async () => {
    const { floorTally, floorTint } = await import('./status');
    expect(floorTint(floorTally([]))).toBeNull();
    expect(floorTint(floorTally(['occupied', 'occupied', 'notice']))).toBe('#ef4444');
    expect(floorTint(floorTally(['available', 'occupied', 'occupied', 'occupied']))).toBe('#f59e0b');
    expect(floorTint(floorTally(['available', 'available', 'occupied', 'occupied']))).toBe('#22c55e');
  });
});

describe('floor tint for blocked floors', () => {
  it('shows a floor that is entirely blocked as blocked grey, not occupied', async () => {
    const { floorTally, floorTint } = await import('./status');
    expect(floorTint(floorTally(['blocked', 'blocked']))).toBe('#9ca3af');
  });
});
