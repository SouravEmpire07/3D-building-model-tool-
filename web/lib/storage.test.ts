import { describe, expect, it } from 'vitest';
import { ALL_BUCKETS, LEASE_DOCS_BUCKET, PURGE_BUCKETS } from './storage';

describe('storage buckets (review fix)', () => {
  it('purges every bucket a company owns, lease documents included', () => {
    for (const b of ALL_BUCKETS) expect(PURGE_BUCKETS).toContain(b);
    expect(PURGE_BUCKETS).toContain(LEASE_DOCS_BUCKET);
  });

  it('keeps lease documents out of the general upload allowlist', () => {
    expect(ALL_BUCKETS as readonly string[]).not.toContain(LEASE_DOCS_BUCKET);
  });
});
