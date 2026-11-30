import { describe, expect, it } from 'vitest';
import { officeLeasesRepository } from './office-leases.repository';

/** A stand-in Supabase client: storage remove/list and the document query, with canned replies. */
function fakeDb(o: {
  removed?: string[];
  listed?: Record<string, string[]>;
  docs?: { data: { file_path: string }[] | null; error: { message: string } | null };
}) {
  const db = {
    storage: {
      from: () => ({
        remove: async () => ({ data: (o.removed ?? []).map((name) => ({ name })), error: null }),
        list: async (dir: string) => ({ data: (o.listed?.[dir] ?? []).map((name) => ({ name })), error: null }),
      }),
    },
    from: () => ({ select: () => ({ eq: async () => o.docs ?? { data: [], error: null } }) }),
  };
  return officeLeasesRepository(db as never);
}

describe('office leases repository (review fixes)', () => {
  it('treats a file that is already gone as removed', async () => {
    const repo = fakeDb({ removed: ['c1/p1/l1/a.pdf'], listed: { 'c1/p1/l1': [] } });
    expect(await repo.removeFiles(['c1/p1/l1/a.pdf', 'c1/p1/l1/b.pdf'])).toBeUndefined();
  });

  it('still refuses when a file was left in place (the storage policy said no)', async () => {
    const repo = fakeDb({ removed: [], listed: { 'c1/p1/l1': ['a.pdf'] } });
    expect(await repo.removeFiles(['c1/p1/l1/a.pdf'])).toMatchObject({ code: '42501' });
  });

  it('reports a failed document query instead of answering "no files"', async () => {
    const repo = fakeDb({ docs: { data: null, error: { message: 'connection reset' } } });
    const r = await repo.listLeaseFilePaths('l1');
    expect(Array.isArray(r)).toBe(false);
    expect(r).toMatchObject({ message: 'connection reset' });
  });
});
