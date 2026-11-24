import { describe, expect, it } from 'vitest';
import type { OfficeLease, OfficeModel } from '@/types/office';
import type { OfficeModelRepository } from '../repositories/office-model.repository';
import { getOfficeModel } from './office-model.service';

const lease = (client: string, seats: number, start: string | null, end: string | null): OfficeLease =>
  ({ id: client, unit_id: 'u1', client_name: client, seats, start_date: start, end_date: end }) as unknown as OfficeLease;

function fakeRepo(model: OfficeModel | null, leases: OfficeLease[] = []) {
  const calls = { leases: 0 };
  const repo: OfficeModelRepository = {
    async loadModel() { return model; },
    async listLeases() { calls.leases += 1; return leases; },
  };
  return { repo, calls };
}

const model = { project: { id: 'p1', name: 'Demo' } } as unknown as OfficeModel;

describe('getOfficeModel', () => {
  it('never loads leases without private access', async () => {
    const { repo, calls } = fakeRepo(model, [lease('Acme', 6, '2025-01-01', null)]);
    const r = await getOfficeModel(repo, 'p1', { withPrivate: false });
    expect(calls.leases).toBe(0);
    expect(r?.privateByUnit).toBeNull();
  });

  it('sums seats over current leases only', async () => {
    const { repo } = fakeRepo(model, [
      lease('Acme', 6, '2025-01-01', null),
      lease('Bluepeak', 4, null, null),
      lease('Former', 9, '2020-01-01', '2025-12-31'),
    ]);
    const r = await getOfficeModel(repo, 'p1', { withPrivate: true, today: '2026-11-23' });
    expect(r?.privateByUnit?.u1).toMatchObject({ clients: ['Acme', 'Bluepeak'], seatsOccupied: 10 });
  });

  it('adds status advice for editors', async () => {
    const withUnits = {
      ...model,
      units: [{ id: 'u1' }],
      officeUnits: [{ unit_id: 'u1', office_status: 'available', seat_capacity: 10 }],
    } as unknown as OfficeModel;
    const { repo } = fakeRepo(withUnits, [lease('Acme', 10, '2025-01-01', null)]);
    const r = await getOfficeModel(repo, 'p1', { withPrivate: true, today: '2026-11-23' });
    expect(r?.privateByUnit?.u1.advice?.suggest).toBe('occupied');
    const viewer = await getOfficeModel(repo, 'p1', { withPrivate: false, today: '2026-11-23' });
    expect(viewer?.privateByUnit).toBeNull();
  });

  it('returns null for a missing project', async () => {
    const { repo } = fakeRepo(null);
    expect(await getOfficeModel(repo, 'nope', { withPrivate: true })).toBeNull();
  });
});
