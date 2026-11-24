import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';
import { officeModelRepository } from './office-model.repository';

/** Records, per table, the columns each paged query is ordered by. */
function fakeDb() {
  const orders: Record<string, string[]> = {};
  const from = (table: string) => {
    const cols: string[] = [];
    const q = {
      select: () => q,
      eq: () => q,
      in: () => q,
      order: (col: string) => { cols.push(col); return q; },
      range: async () => { orders[table] = cols; return { data: table === 'units' ? [{ id: 'u1' }] : [], error: null }; },
      maybeSingle: async () => ({ data: { id: 'p1', project_id: 'p1' }, error: null }),
    };
    return q;
  };
  return { db: { from } as unknown as SupabaseClient<Database>, orders };
}

const UNIQUE_LAST: Record<string, string> = {
  blocks: 'id', buildings: 'id', office_buildings: 'building_id', floors: 'id',
  units: 'id', office_units: 'unit_id', unit_shapes: 'id', office_leases: 'id', office_floors: 'floor_id', office_blocks: 'block_id',
};

describe('officeModelRepository paging', () => {
  it('orders every paged read by a unique column last, so pages never overlap or skip', async () => {
    const { db, orders } = fakeDb();
    const repo = officeModelRepository(db);
    await repo.loadModel('p1');
    await repo.listLeases('p1');
    for (const [table, key] of Object.entries(UNIQUE_LAST)) {
      expect(orders[table], table).toBeDefined();
      expect(orders[table].at(-1), table).toBe(key);
    }
  });
});
