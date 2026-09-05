'use client';

import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';

export default function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        await createBrowserClient().auth.signOut();
        router.push('/admin/login');
        router.refresh();
      }}
      className="mt-2 w-full rounded-md border border-[color:var(--color-line)] px-3 py-1.5 text-[12.5px] font-medium text-[color:var(--color-muted)] hover:bg-[color:var(--color-paper-2)] hover:text-[color:var(--color-ink)]"
    >
      Sign out
    </button>
  );
}
