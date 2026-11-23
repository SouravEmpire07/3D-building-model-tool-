import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Project } from '@/types/db';
import type { OfficeProject } from '@/types/office';

/**
 * The only code that touches Supabase for office projects (layered pattern,
 * decision 20). It is handed the REQUEST's client, so row-level security still
 * applies to the real caller; it never uses the service-role key.
 */

export type RepoError = { code?: string; message: string };

/**
 * The fields a person chooses. Everything that makes it an office project
 * (kind, draft, map view off, identifier pattern) is fixed inside the database
 * function, not sent from here.
 */
export type NewOfficeProject = Pick<
  Project,
  'company_id' | 'name' | 'slug' | 'description' | 'rera_number' | 'latitude' | 'longitude'
>;

export type OfficeProjectsRepository = {
  /**
   * Creates the project and its office settings in ONE transaction
   * (`public.office_create_project`), so a failure can never leave half of it.
   */
  createOfficeProject(row: NewOfficeProject): Promise<{ id: string } | RepoError>;
  getOfficeProject(projectId: string): Promise<OfficeProject | null>;
};

export function isRepoError(v: unknown): v is RepoError {
  return typeof v === 'object' && v !== null && 'message' in v && !('id' in v);
}

export function officeProjectsRepository(db: SupabaseClient<Database>): OfficeProjectsRepository {
  return {
    async createOfficeProject(row) {
      const { data, error } = await db.rpc('office_create_project', {
        p_company_id: row.company_id,
        p_name: row.name,
        p_slug: row.slug,
        p_description: row.description,
        p_rera_number: row.rera_number,
        p_latitude: row.latitude,
        p_longitude: row.longitude,
      });
      if (error || !data) return { code: error?.code, message: error?.message || 'Could not create the project.' };
      return { id: data };
    },

    async getOfficeProject(projectId) {
      const { data } = await db.from('office_projects').select('*').eq('project_id', projectId).maybeSingle();
      return (data as OfficeProject | null) ?? null;
    },
  };
}
