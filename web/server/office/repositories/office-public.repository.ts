import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/db';

/** Reads behind the public-page rebuild (Phase 6): the slugs that make up a project's public route. */
export type OfficePublicRepository = {
  publicSlugs(projectId: string): Promise<{ companySlug: string; projectSlug: string } | null>;
};

export function officePublicRepository(db: SupabaseClient<Database>): OfficePublicRepository {
  return {
    async publicSlugs(projectId) {
      const { data } = await db.from('projects').select('slug, companies(slug)').eq('id', projectId).maybeSingle();
      const row = data as { slug: string; companies: { slug: string } | { slug: string }[] | null } | null;
      const company = Array.isArray(row?.companies) ? row?.companies[0] : row?.companies;
      return row?.slug && company?.slug ? { companySlug: company.slug, projectSlug: row.slug } : null;
    },
  };
}
