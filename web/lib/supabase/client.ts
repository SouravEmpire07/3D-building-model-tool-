import { createBrowserClient as create } from '@supabase/ssr';
import type { Database } from '@/types/db';

/** Browser client. RLS applies; the anon key is public by design. */
export function createBrowserClient() {
  return create<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
