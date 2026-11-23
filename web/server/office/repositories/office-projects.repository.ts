import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Project } from '@/types/db';
import type { OfficeProject } from '@/types/office';

/**
 * The only code that touches Supabase for office projects (layered pattern,
 * decision 20). It is handed the REQUEST's client, so row-level security still
 * applies to the real caller; it never uses the service-role key.
 */

export type RepoError = { code?: string; message: string };

export type NewOfficeProjectRow = Pick<
  Project,
  | 'company_id' | 'name' | 'slug' | 'kind' | 'description' | 'rera_number'
  | 'latitude' | 'longitude' | 'identifier_pattern' | 'is_published' | 'map_view_enabled'
>;

export type OfficeProjectsRepository = {
  insertProject(row: NewOfficeProjectRow): Promise<{ id: string } | RepoError>;
  /** Sends only project_id: the ownership trigger fills company_id from the project. */
  insertOfficeProject(projectId: string): Promise<null | RepoError>;
  deleteProject(id: string): Promise<void>;
  getOfficeProject(projectId: string): Promise<OfficeProject | null>;
};

export function isRepoError(v: unknown): v is RepoError {
  return typeof v === 'object' && v !== null && 'message' in v && !('id' in v);
}

function toRepoError(err: { code?: string; message?: string } | null, fallback: string): RepoError {
  return { code: err?.code, message: err?.message || fallback };
}

export function officeProjectsRepository(db: SupabaseClient<Database>): OfficeProjectsRepository {
  return {
    async insertProject(row) {
      const { data, error } = await db.from('projects').insert(row).select('id').maybeSingle();
      if (error || !data) return toRepoError(error, 'Could not create the project.');
      return { id: data.id };
    },

    async insertOfficeProject(projectId) {
      const { error } = await db.from('office_projects').insert({ project_id: projectId });
      return error ? toRepoError(error, 'Could not save the office settings.') : null;
    },

    async deleteProject(id) {
      await db.from('projects').delete().eq('id', id);
    },

    async getOfficeProject(projectId) {
      const { data } = await db.from('office_projects').select('*').eq('project_id', projectId).maybeSingle();
      return (data as OfficeProject | null) ?? null;
    },
  };
}
