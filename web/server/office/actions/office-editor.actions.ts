'use server';

import { revalidatePath } from 'next/cache';
import { revalidateOfficePublic } from './revalidate-public';
import { createServerClient } from '@/lib/supabase/server';
import type { ActionResult } from '@/types/office';
import { officeEditorRepository, type OfficeEditorRepository } from '../repositories/office-editor.repository';
import * as svc from '../services/office-editor.service';

/**
 * Server actions for the managed-office editor: who is calling, then hand over
 * to the service. The repository runs on the caller's own cookie session, so
 * row-level security and the database functions' write check decide what this
 * member may change. On success the office pages of that project re-render.
 */

async function act<I extends { projectId: string }, T>(
  input: I,
  call: (repo: OfficeEditorRepository, input: I) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: 'Sign in again.' };
  const result = await call(officeEditorRepository(db), input);
  if (result.ok) {
    revalidatePath(`/admin/projects/${input.projectId}`, 'layout');
    await revalidateOfficePublic(db, input.projectId);
  }
  return result;
}

type In<F> = F extends (repo: OfficeEditorRepository, input: infer I) => unknown ? I : never;

export async function setGridAction(i: In<typeof svc.setGrid>) { return act(i, svc.setGrid); }
export async function setScaleAction(i: In<typeof svc.setScale>) { return act(i, svc.setScale); }
export async function replaceSiteImageAction(i: In<typeof svc.replaceSiteImage>) { return act(i, svc.replaceSiteImage); }
export async function importSiteImageAction(i: In<typeof svc.importSiteImage>) { return act(i, svc.importSiteImage); }
export async function moveAllAction(i: In<typeof svc.moveAll>) { return act(i, svc.moveAll); }
export async function createTowerAction(i: In<typeof svc.createTower>) { return act(i, svc.createTower); }
export async function updateTowerAction(i: In<typeof svc.updateTower>) { return act(i, svc.updateTower); }
export async function setFloorCountAction(i: In<typeof svc.setFloorCount>) { return act(i, svc.setFloorCount); }
export async function deleteTowerAction(i: In<typeof svc.deleteTower>) { return act(i, svc.deleteTower); }
export async function applyFloorRangeAction(i: In<typeof svc.applyFloorRange>) { return act(i, svc.applyFloorRange); }
export async function setFloorPlanAction(i: In<typeof svc.setFloorPlan>) { return act(i, svc.setFloorPlan); }
export async function setFloorLabelAction(i: In<typeof svc.setFloorLabel>) { return act(i, svc.setFloorLabel); }
export async function createBlockAction(i: In<typeof svc.createBlock>) { return act(i, svc.createBlock); }
export async function renameBlockAction(i: In<typeof svc.renameBlock>) { return act(i, svc.renameBlock); }
export async function deleteBlockAction(i: In<typeof svc.deleteBlock>) { return act(i, svc.deleteBlock); }
export async function reorderBlocksAction(i: In<typeof svc.reorderBlocks>) { return act(i, svc.reorderBlocks); }
export async function saveBlockDetailsAction(i: In<typeof svc.saveBlockDetails>) { return act(i, svc.saveBlockDetails); }
export async function saveTowerDetailsAction(i: In<typeof svc.saveTowerDetails>) { return act(i, svc.saveTowerDetails); }
export async function saveFloorDetailsAction(i: In<typeof svc.saveFloorDetails>) { return act(i, svc.saveFloorDetails); }
