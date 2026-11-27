'use server';

import { createServerClient } from '@/lib/supabase/server';
import { revalidateOfficePublic } from './revalidate-public';
import { officeProjectsRepository } from '../repositories/office-projects.repository';
import {
  createOfficeProject,
  type ActionResult,
  type CreateOfficeProjectInput,
} from '../services/office-projects.service';

/**
 * Server action: who is calling, then hand over to the service. The repository
 * runs on the caller's own cookie session, so row-level security decides
 * whether this member may create a project for that company.
 */
export async function createOfficeProjectAction(
  input: CreateOfficeProjectInput,
): Promise<ActionResult<{ id: string }>> {
  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: 'Sign in again.' };

  return createOfficeProject(officeProjectsRepository(db), input);
}

/**
 * After the publish toggle on the office manage screen: rebuild the project's
 * public pages, so going live (or back to draft) shows at once instead of after
 * the 5-minute refresh. Only re-renders pages; row-level security still decides
 * what they show, and the slug read finds nothing for a member who cannot see the project.
 */
export async function refreshOfficePublicAction(projectId: string): Promise<void> {
  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return;
  await revalidateOfficePublic(db, projectId);
}
