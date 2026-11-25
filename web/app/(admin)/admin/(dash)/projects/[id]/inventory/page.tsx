import { notFound, redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { CAN_WRITE_RANK, projectRank, requireMember } from '@/lib/admin';
import { PROJECT_COLUMNS, UNIT_COLUMNS } from '@/lib/queries';
import type { Project, Unit } from '@/types/db';
import InventoryTable, { type BuildingLite, type FloorLite } from '@/components/admin/InventoryTable';

export const dynamic = 'force-dynamic';

/**
 * The whole project's inventory in one table.
 *
 * Deliberately NOT gated on edit rank: a viewer — the sales desk — is the
 * heaviest user of bulk status, which is the one thing their role allows. The
 * table hands `canEdit` down so the bulk editor offers status only, matching
 * what the `units_guard_viewer` trigger would enforce anyway.
 */
export default async function InventoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireMember();
  const db = await createServerClient();

  // A member with no access to this project can't select it at all (RLS), so a
  // missing row is the same answer as "not yours".
  const { data } = await db.from('projects').select(PROJECT_COLUMNS).eq('id', id).maybeSingle();
  const project = data as Project | null;
  if (!project) notFound();
  // Office units are edited only from the office screens (Phase 6, L2): this residential screen's status
  // menu and bulk edit would only meet the database guard, and could edit area or price outside the office editor.
  if (project.kind === 'managed_office') redirect(`/admin/projects/${project.id}`);

  const [rank, unitsRes, buildingsRes, floorsRes] = await Promise.all([
    projectRank(ctx, project),
    // Shapes are not read here: this view never draws, and a project's shapes
    // are a far bigger payload than its units.
    db.from('units').select(UNIT_COLUMNS).eq('project_id', project.id).limit(5000),
    db.from('buildings').select('id,name').eq('project_id', project.id)
      .order('display_order', { ascending: true }),
    db.from('floors').select('id,building_id,level,label').eq('project_id', project.id)
      .order('level', { ascending: true }),
  ]);

  return (
    <InventoryTable
      project={project}
      units={(unitsRes.data as Unit[] | null) ?? []}
      buildings={(buildingsRes.data as BuildingLite[] | null) ?? []}
      floors={(floorsRes.data as FloorLite[] | null) ?? []}
      canEdit={rank >= CAN_WRITE_RANK}
    />
  );
}
