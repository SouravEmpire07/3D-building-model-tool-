import { describe, expect, it } from 'vitest';
import type { OfficeLeasesRepository } from '../repositories/office-leases.repository';
import { addDocument, deleteLease, prepareDocumentUpload, saveLease } from './office-leases.service';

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
      projectId: 'p1', leaseId: 'l1', fileName: 'notes.txt', contentType: 'text/plain', size: 10,
    });
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  // Review fix: the company and project come from the lease itself, never from what the browser sent.
  const owned = (owner: { projectId: string; companyId: string } | null) => {
    const signed: string[] = [];
    const added: string[] = [];
    const repo = {
      leaseOwner: async () => owner,
      signUpload: async (path: string) => { signed.push(path); return { path, token: 't' }; },
      addDocument: async (_lease: string, path: string) => { added.push(path); return { id: 'd1' }; },
    } as unknown as OfficeLeasesRepository;
    return { repo, signed, added };
  };
  const pdf = { fileName: 'Agreement.pdf', contentType: 'application/pdf', size: 1000 };

  it("signs uploads under the lease's own company and project", async () => {
    const { repo, signed } = owned({ projectId: 'p1', companyId: 'c9' });
    const r = await prepareDocumentUpload(repo, { projectId: 'p1', leaseId: 'l1', ...pdf });
    expect(r.ok).toBe(true);
    expect(signed[0]).toMatch(/^c9\/p1\/l1\/.+\.pdf$/);
  });

  it('refuses an upload for a lease of another project', async () => {
    const { repo, signed } = owned({ projectId: 'p2', companyId: 'c1' });
    expect((await prepareDocumentUpload(repo, { projectId: 'p1', leaseId: 'l1', ...pdf })).ok).toBe(false);
    expect(signed).toEqual([]);
  });

  it('refuses an upload for a lease it cannot see', async () => {
    const { repo, signed } = owned(null);
    expect((await prepareDocumentUpload(repo, { projectId: 'p1', leaseId: 'l1', ...pdf })).ok).toBe(false);
    expect(signed).toEqual([]);
  });

  it("records a document only inside the lease's own folder", async () => {
    const { repo, added } = owned({ projectId: 'p1', companyId: 'c1' });
    expect((await addDocument(repo, { projectId: 'p1', leaseId: 'l1', path: 'c1/p1/l1/a.pdf', displayName: 'A' })).ok).toBe(true);
    expect((await addDocument(repo, { projectId: 'p1', leaseId: 'l1', path: 'cX/p1/l1/a.pdf', displayName: 'A' })).ok).toBe(false);
    expect(added).toEqual(['c1/p1/l1/a.pdf']);
  });

  it('refuses to record a document on a lease of another project', async () => {
    const { repo, added } = owned({ projectId: 'p2', companyId: 'c1' });
    expect((await addDocument(repo, { projectId: 'p1', leaseId: 'l1', path: 'c1/p1/l1/a.pdf', displayName: 'A' })).ok).toBe(false);
    expect(added).toEqual([]);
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

  it('keeps the lease when its document list cannot be read', async () => {
    const calls: string[] = [];
    const repo = {
      listLeaseFilePaths: async () => ({ code: 'XX000', message: 'connection reset' }),
      removeFiles: async () => { calls.push('remove'); },
      deleteLease: async () => { calls.push('delete'); },
    } as unknown as OfficeLeasesRepository;
    const r = await deleteLease(repo, { projectId: 'p1', leaseId: 'l1' });
    expect(r.ok).toBe(false);
    expect(calls).toEqual([]);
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
