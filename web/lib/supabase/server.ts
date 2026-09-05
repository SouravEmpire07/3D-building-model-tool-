import { createServerClient as createSSR } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { Database } from '@/types/db';

/**
 * Cookie-free anon client for cacheable public pages. Reading cookies() opts a
 * route into per-request rendering, so anything static must use this.
 */
export function createStaticClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  );
}

/** Auth-aware client for admin pages and any route that reads the session. */
export async function createServerClient() {
  const store = await cookies();
  return createSSR<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll(list) {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // Server Component context — cookies are read-only here.
          }
        },
      },
    },
  );
}
