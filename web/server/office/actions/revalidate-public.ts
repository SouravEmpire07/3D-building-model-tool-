import type { SupabaseClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { publicPagesToRebuild } from '@/lib/office/public-path';
import type { Database } from '@/types/db';
import { officePublicRepository } from '../repositories/office-public.repository';

/**
 * After an office edit, rebuild the project's public pages (landing, /plan, unit
 * pages) so a new visitor opens the current state instead of a copy up to five
 * minutes old (Phase 6, L6/L7). Silent when the project cannot be read.
 */
export async function revalidateOfficePublic(db: SupabaseClient<Database>, projectId: string): Promise<void> {
  const slugs = await officePublicRepository(db).publicSlugs(projectId);
  if (!slugs) return;
  // A concrete URL takes no type: with 'page'/'layout' Next tags `<path>/page`, which never matches the cached
  // page's own tag `_N_T_<path>` (verified with NEXT_PRIVATE_DEBUG_CACHE on the production server).
  for (const page of publicPagesToRebuild(slugs.companySlug, slugs.projectSlug)) revalidatePath(page);
}
