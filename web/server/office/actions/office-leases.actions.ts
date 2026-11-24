'use server';

import { revalidatePath } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import type { ActionResult } from '@/types/office';
import { officeLeasesRepository, type OfficeLeasesRepository } from '../repositories/office-leases.repository';
import * as svc from '../services/office-leases.service';

/** Server actions for managed-office leases (Phase 4): who is calling, then the service. */

async function act<I extends { projectId: string }, T>(
  input: I,
  call: (repo: OfficeLeasesRepository, input: I) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: 'Sign in again.' };
  const result = await call(officeLeasesRepository(db), input);
  if (result.ok) revalidatePath(`/admin/projects/${input.projectId}`, 'layout');
  return result;
}

type In<F> = F extends (repo: OfficeLeasesRepository, input: infer I) => unknown ? I : never;

export async function saveLeaseAction(i: In<typeof svc.saveLease>) { return act(i, svc.saveLease); }
export async function endLeaseAction(i: In<typeof svc.endLease>) { return act(i, svc.endLease); }
export async function deleteLeaseAction(i: In<typeof svc.deleteLease>) { return act(i, svc.deleteLease); }
export async function prepareDocumentUploadAction(i: In<typeof svc.prepareDocumentUpload>) { return act(i, svc.prepareDocumentUpload); }
export async function addDocumentAction(i: In<typeof svc.addDocument>) { return act(i, svc.addDocument); }
export async function deleteDocumentAction(i: In<typeof svc.deleteDocument>) { return act(i, svc.deleteDocument); }
