'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';

export type MutationResult = { error: { message: string } | null };

/**
 * One write at a time, keyed, with one error line for the whole layer.
 *
 * The key is what makes a busy state land on the control that was pressed
 * rather than on every button on the screen — a floor list has thirty of them.
 * `router.refresh()` is how the server-rendered props (buildings, floors,
 * units) come back; it is not instant and must not be doubled up with a manual
 * reload.
 */
export type Mutator = {
  error: string | null;
  setError: (message: string | null) => void;
  busy: (key: string) => boolean;
  anyBusy: boolean;
  run: (key: string, fn: () => Promise<MutationResult>) => Promise<boolean>;
};

export function useMutator(): Mutator {
  const router = useRouter();
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (k: string, fn: () => Promise<MutationResult>) => {
      setKey(k);
      setError(null);
      let failed: string | null = null;
      try {
        const { error: err } = await fn();
        if (err) failed = err.message;
      } catch (e) {
        failed = e instanceof Error ? e.message : 'That did not save.';
      }
      setKey(null);
      if (failed) { setError(failed); return false; }
      router.refresh();
      return true;
    },
    [router],
  );

  return {
    error,
    setError,
    busy: useCallback((k: string) => key === k, [key]),
    anyBusy: key !== null,
    run,
  };
}
