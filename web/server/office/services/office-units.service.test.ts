import { describe, expect, it } from 'vitest';
import type { OfficeUnitsRepository } from '../repositories/office-units.repository';
import { createUnits, saveUnitDetails, setUnitStatus } from './office-units.service';

function fakeRepo(reply: unknown = undefined) {
  const calls: { name: string; args: unknown[] }[] = [];
  const repo = new Proxy({}, {
    get: (_t, name: string) => async (...args: unknown[]) => { calls.push({ name, args }); return reply; },
  }) as OfficeUnitsRepository;
  return { repo, calls };
}
const square = [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][];
const details = {
  projectId: 'p1', unitId: 'u1', unitType: 'suite' as const, seatCapacity: 10, cabins: 1, meetingRooms: 1,
  fitOut: null, askingRent: 100, askingRentBasis: 'per_seat_month' as const, askingDeposit: null, availableFrom: null,
};

describe('office units service', () => {
  it("explains that an office unit's status is changed from the office screens", async () => {
    const { repo } = fakeRepo({ code: 'P0001', message: 'OFFICE:status_via_office' });
    const r = await setUnitStatus(repo, { projectId: 'p1', unitId: 'u1', status: 'occupied' });
    expect(r).toEqual({ ok: false, error: "Change an office unit's status from the office screens." });
  });

  it('refuses a deposit that is not a whole number of months from 0 to 36', async () => {
    for (const askingDeposit of [2.5, 37, -1]) {
      const { repo, calls } = fakeRepo();
      const r = await saveUnitDetails(repo, { ...details, askingDeposit, typedAreaSqft: null });
      expect(r).toEqual({ ok: false, error: 'The deposit is a whole number of months, 0 to 36.' });
      expect(calls).toHaveLength(0);
    }
  });

  it('accepts a deposit of 36 months or none', async () => {
    for (const askingDeposit of [36, null]) {
      const { repo, calls } = fakeRepo();
      const r = await saveUnitDetails(repo, { ...details, askingDeposit, typedAreaSqft: null });
      expect(r.ok).toBe(true);
      expect(calls.find((c) => c.name === 'saveUnitDetails')?.args[1]).toMatchObject({ asking_deposit: askingDeposit });
    }
  });

  it('explains a missing tower code', async () => {
    const { repo } = fakeRepo({ code: 'P0001', message: 'OFFICE:needs_code' });
    const r = await createUnits(repo, { projectId: 'p1', floorId: 'f1', units: [{ nn: '01', polygon: square, unitType: 'suite', seatCapacity: null }] });
    expect(r).toEqual({ ok: false, error: 'Give this tower a code first (Tower tab → Code), so its units can be named.' });
  });

  it('refuses an unknown status', async () => {
    const { repo, calls } = fakeRepo();
    const r = await setUnitStatus(repo, { projectId: 'p1', unitId: 'u1', status: 'sold' as never });
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('treats zero rows as no permission', async () => {
    const { repo } = fakeRepo({ code: '42501', message: 'no rows changed' });
    const r = await setUnitStatus(repo, { projectId: 'p1', unitId: 'u1', status: 'reserved' });
    expect(r).toEqual({ ok: false, error: 'Your role cannot edit this project.' });
  });

  it('sets typed area or clears it', async () => {
    const a = fakeRepo();
    await saveUnitDetails(a.repo, { ...details, typedAreaSqft: 4200 });
    expect(a.calls.find((c) => c.name === 'setTypedArea')?.args).toEqual(['u1', 4200]);
    const b = fakeRepo();
    await saveUnitDetails(b.repo, { ...details, typedAreaSqft: null });
    expect(b.calls.find((c) => c.name === 'setTypedArea')?.args).toEqual(['u1', null]);
  });
});
