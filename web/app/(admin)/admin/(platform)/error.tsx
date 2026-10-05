'use client';

import Link from 'next/link';
import { useEffect } from 'react';

/**
 * Something in this console threw. It is almost always a query — a database
 * that is briefly unreachable, or a column a migration has not added yet — so
 * the useful thing is a retry that re-runs the render, not an apology.
 *
 * The message is shown because the only people who ever see this screen are
 * the two who can act on it. `digest` is the id in the server log.
 */
export default function PlatformError({
  error, reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => { console.error(error); }, [error]);

  return (
    <div className="mx-auto w-full max-w-[62ch] px-5 py-14 sm:px-8">
      <h1 className="pl-title">That did not load</h1>
      <p className="pl-lead mt-2">Nothing was changed. Try again first.</p>

      <p className="pl-num pl-well mt-5 break-words px-3 py-2.5 text-[12px] text-[color:var(--pl-muted)]">
        {error.message || 'No message was reported.'}
        {error.digest && (
          <span className="pl-micro mt-1.5 block">log reference {error.digest}</span>
        )}
      </p>

      <div className="mt-6 flex flex-wrap gap-2.5">
        <button type="button" className="pl-btn" onClick={reset}>Try again</button>
        <Link href="/admin/platform" className="pl-btn pl-btn-ghost">Back to companies</Link>
      </div>
    </div>
  );
}
