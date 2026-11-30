import { describe, expect, it } from 'vitest';
import { officeEditorRepository } from './office-editor.repository';

/**
 * A stand-in Supabase client for single-row table writes. A write that row-level security silently blocks touches
 * no rows and returns no error, so the repository must ask for the changed rows back and treat none as refused.
 */
function fakeDb(rows: { id: string }[]) {
  const chain = (): Record<string, unknown> => {
    const c: Record<string, unknown> = {
      eq: () => c,
      select: async () => ({ data: rows, error: null }),
      // Awaiting the write without asking for rows back: no error, no data — what Supabase answers either way.
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok),
    };
    return c;
  };
  const db = { from: () => ({ update: () => chain(), delete: () => chain() }) };
  return officeEditorRepository(db as never);
}

describe('office editor repository: single-row writes (review fix)', () => {
  it('reports a blocked rename, delete, reorder or label change as refused', async () => {
    const blocked = fakeDb([]);
    expect(await blocked.renameBlock('b1', 'North')).toMatchObject({ code: '42501' });
    expect(await blocked.deleteBlock('b1')).toMatchObject({ code: '42501' });
    expect(await blocked.reorderBlocks(['b1', 'b2'])).toMatchObject({ code: '42501' });
    expect(await blocked.setFloorLabel('f1', 'G')).toMatchObject({ code: '42501' });
  });

  it('reports a write that changed its row as done', async () => {
    const allowed = fakeDb([{ id: 'x' }]);
    expect(await allowed.renameBlock('b1', 'North')).toBeUndefined();
    expect(await allowed.deleteBlock('b1')).toBeUndefined();
    expect(await allowed.reorderBlocks(['b1', 'b2'])).toBeUndefined();
    expect(await allowed.setFloorLabel('f1', 'G')).toBeUndefined();
  });
});
