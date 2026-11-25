'use server';

import { revalidatePath } from 'next/cache';
import { revalidateOfficePublic } from './revalidate-public';
import { createServerClient } from '@/lib/supabase/server';
import type { ActionResult } from '@/types/office';
import { officeUnitsRepository, type OfficeUnitsRepository } from '../repositories/office-units.repository';
import * as svc from '../services/office-units.service';

/** Server actions for managed-office units (Phase 4): who is calling, then the service. */

async function act<I extends { projectId: string }, T>(
  input: I,
  call: (repo: OfficeUnitsRepository, input: I) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: 'Sign in again.' };
  const result = await call(officeUnitsRepository(db), input);
  if (result.ok) {
    revalidatePath(`/admin/projects/${input.projectId}`, 'layout');
    await revalidateOfficePublic(db, input.projectId);
  }
  return result;
}

type In<F> = F extends (repo: OfficeUnitsRepository, input: infer I) => unknown ? I : never;

export async function createUnitsAction(i: In<typeof svc.createUnits>) { return act(i, svc.createUnits); }
export async function updateUnitShapeAction(i: In<typeof svc.updateUnitShape>) { return act(i, svc.updateUnitShape); }
export async function renameUnitAction(i: In<typeof svc.renameUnit>) { return act(i, svc.renameUnit); }
export async function deleteUnitAction(i: In<typeof svc.deleteUnit>) { return act(i, svc.deleteUnit); }
export async function setTowerCodeAction(i: In<typeof svc.setTowerCode>) { return act(i, svc.setTowerCode); }
export async function saveUnitDetailsAction(i: In<typeof svc.saveUnitDetails>) { return act(i, svc.saveUnitDetails); }
export async function setUnitStatusAction(i: In<typeof svc.setUnitStatus>) { return act(i, svc.setUnitStatus); }
