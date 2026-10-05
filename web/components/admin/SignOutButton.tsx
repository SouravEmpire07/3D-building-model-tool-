'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';

/**
 * The way out, in the two shapes the rail has room for.
 *
 * Collapsed the address is not truncatable to anything useful at 60px, so it is
 * dropped rather than shown as three characters and an ellipsis — but the
 * control itself never goes away, and the accessible name says what it does
 * either way.
 */
export default function SignOutButton({
  collapsed = false, email,
}: { collapsed?: boolean; email?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    // Not reset on the success path: the navigation below is already under way
    // and a second click must not fire a second sign-out.
    setBusy(true);
    await createBrowserClient().auth.signOut();
    router.push('/admin/login');
    router.refresh();
  }

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={signOut}
        disabled={busy}
        aria-label="Sign out"
        title={email ? `Sign out — ${email}` : 'Sign out'}
        className="ca-icon-btn"
      >
        <SignOutIcon />
      </button>
    );
  }

  return (
    <button type="button" onClick={signOut} disabled={busy} className="ca-quiet -mr-1.5">
      {busy ? 'Signing out' : 'Sign out'}
    </button>
  );
}

function SignOutIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="17" height="17" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.5 21H5.5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 16.5 4.5-4.5L16 7.5" />
      <path d="M20.5 12H9.5" />
    </svg>
  );
}
