import { notFound } from 'next/navigation';
import { CAN_WRITE_RANK, projectRank, requireMember } from '@/lib/admin';
import { createServerClient } from '@/lib/supabase/server';
import { officeModelRepository } from '@/server/office/repositories/office-model.repository';
import { getOfficeModel } from '@/server/office/services/office-model.service';
import OfficeEditor from '@/components/admin/office/editor/OfficeEditor';
import type { Project } from '@/types/db';
import '@/components/admin/project/project.css';

export const dynamic = 'force-dynamic';

/**
 * The managed-office editor workspace: site, buildings, towers and floors on
 * one pad (Phase 3). Same gate as the 3D view. Editors (rank ≥ 2) edit; viewers
 * get the same workspace read-only. Leases are never loaded here.
 */
export default async function OfficeEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireMember();
  const db = await createServerClient();

  const { data } = await db.from('projects').select('*').eq('id', id).maybeSingle();
  const project = data as Project | null;
  if (!project || project.kind !== 'managed_office') notFound();

  const rank = await projectRank(ctx, project);
  if (rank === 0) notFound();

  const loaded = await getOfficeModel(officeModelRepository(db), project.id, { withPrivate: false });
  if (!loaded) notFound();

  return <OfficeEditor model={loaded.model} canEdit={rank >= CAN_WRITE_RANK} />;
}
