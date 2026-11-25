import { describe, expect, it } from 'vitest';
import type { Unit } from '@/types/db';
import type { OfficeUnit } from '@/types/office';
import { officeAvailability } from './availability';

const u = (id: string, area: number) => ({ id, area_sqft: area }) as unknown as Unit;
const o = (unit_id: string, office_status: string) => ({ unit_id, office_status }) as unknown as OfficeUnit;

describe('officeAvailability', () => {
  it('counts available and notice-given units and their area separately', () => {
    const r = officeAvailability({
      units: [u('a', 1000), u('b', 500), u('c', 700), u('d', 900), u('e', 300)],
      officeUnits: [o('a', 'available'), o('b', 'available'), o('c', 'notice'), o('d', 'occupied')],
    });
    expect(r).toEqual({ total: 5, availableUnits: 2, availableSqft: 1500, noticeUnits: 1, noticeSqft: 700 });
  });
  it('is all zeros for an empty model', () =>
    expect(officeAvailability({ units: [], officeUnits: [] }))
      .toEqual({ total: 0, availableUnits: 0, availableSqft: 0, noticeUnits: 0, noticeSqft: 0 }));
  it('rounds square feet to whole numbers', () => {
    const r = officeAvailability({ units: [u('a', 100.4), u('b', 100.4)], officeUnits: [o('a', 'available'), o('b', 'available')] });
    expect(r.availableSqft).toBe(201);
  });
});
