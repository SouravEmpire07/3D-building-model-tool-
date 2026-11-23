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
