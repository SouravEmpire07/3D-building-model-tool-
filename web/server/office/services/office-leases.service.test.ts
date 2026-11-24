import { describe, expect, it } from 'vitest';
import type { OfficeLeasesRepository } from '../repositories/office-leases.repository';
import { deleteLease, prepareDocumentUpload, saveLease } from './office-leases.service';

function fakeRepo(reply: unknown = undefined) {
  const calls: { name: string; args: unknown[] }[] = [];
  const repo = new Proxy({}, {
    get: (_t, name: string) => async (...args: unknown[]) => { calls.push({ name, args }); return reply; },
  }) as OfficeLeasesRepository;
  return { repo, calls };
}
const lease = {
  projectId: 'p1', unitId: 'u1', clientName: 'Acme', contactName: '', contactPhone: '', contactEmail: '',
  seats: 6, startDate: '2026-01-01', endDate: null, lockInUntil: null, noticePeriodDays: null, noticeGivenOn: null,
  rentAmount: null, rentBasis: null, depositAmount: null, notes: '',
};

describe('office leases service', () => {
  it('refuses an end date before the start', async () => {
    const { repo, calls } = fakeRepo({ id: 'l1' });
    const r = await saveLease(repo, { ...lease, endDate: '2025-12-31' });
    expect(r).toEqual({ ok: false, error: 'The end date is before the start date.' });
    expect(calls).toHaveLength(0);
  });

  it('refuses a bad email', async () => {
    const { repo } = fakeRepo({ id: 'l1' });
    expect((await saveLease(repo, { ...lease, contactEmail: 'not-an-email' })).ok).toBe(false);
  });

  it('passes the seat-check sentence through', async () => {
    const { repo } = fakeRepo({ code: 'P0001', message: 'This lease needs 5 seat(s) but only 4 of 10 are free.' });
    expect(await saveLease(repo, lease)).toEqual({ ok: false, error: 'This lease needs 5 seat(s) but only 4 of 10 are free.' });
  });

  it('refuses a lease file of the wrong type', async () => {
    const { repo, calls } = fakeRepo({ path: 'x', token: 't' });
    const r = await prepareDocumentUpload(repo, {
      projectId: 'p1', companyId: 'c1', leaseId: 'l1', fileName: 'notes.txt', contentType: 'text/plain', size: 10,
    });
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('signs uploads under company/project/lease', async () => {
    const { repo, calls } = fakeRepo({ path: 'x', token: 't' });
    await prepareDocumentUpload(repo, {
      projectId: 'p1', companyId: 'c1', leaseId: 'l1', fileName: 'Agreement.pdf', contentType: 'application/pdf', size: 1000,
    });
    expect(String(calls[0].args[0])).toMatch(/^c1\/p1\/l1\/.+\.pdf$/);
  });

  it("removes a lease's files before deleting the lease", async () => {
    const calls: string[] = [];
    const repo = {
      listLeaseFilePaths: async () => { calls.push('list'); return ['c1/p1/l1/a.pdf', 'c1/p1/l1/b.pdf']; },
      removeFiles: async (paths: string[]) => { calls.push(`remove:${paths.length}`); },
      deleteLease: async () => { calls.push('delete'); },
    } as unknown as OfficeLeasesRepository;
    const r = await deleteLease(repo, { projectId: 'p1', leaseId: 'l1' });
    expect(r.ok).toBe(true);
    expect(calls).toEqual(['list', 'remove:2', 'delete']);
  });

  it('keeps the lease when its files cannot be removed', async () => {
    const calls: string[] = [];
    const repo = {
      listLeaseFilePaths: async () => ['c1/p1/l1/a.pdf'],
      removeFiles: async () => ({ code: '42501', message: 'no rows changed' }),
      deleteLease: async () => { calls.push('delete'); },
    } as unknown as OfficeLeasesRepository;
    const r = await deleteLease(repo, { projectId: 'p1', leaseId: 'l1' });
    expect(r.ok).toBe(false);
    expect(calls).toEqual([]);
  });
});
