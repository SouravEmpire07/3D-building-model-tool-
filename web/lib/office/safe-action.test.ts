import { describe, expect, it } from 'vitest';
import { safeAction } from './safe-action';

describe('safeAction', () => {
  it('passes a result through unchanged', async () => {
    expect(await safeAction(Promise.resolve({ ok: true as const, data: { id: 'p1' } })))
      .toEqual({ ok: true, data: { id: 'p1' } });
  });

  it('turns a thrown call (network drop, stale deploy) into a readable failure', async () => {
    expect(await safeAction(Promise.reject(new Error('Failed to fetch'))))
      .toEqual({ ok: false, error: 'Could not reach the server. Check your connection and try again.' });
  });
});
