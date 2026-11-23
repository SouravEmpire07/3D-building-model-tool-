import type { OfficeLease, OfficeModel } from '@/types/office';
import type { OfficeModelRepository } from '../repositories/office-model.repository';

/**
 * What the viewer gets. Lease-derived facts (clients, seats occupied) are kept
 * OUT of the model and returned separately, only when the caller is allowed to
 * see leases, so the public page can never carry them by accident.
 */

export type UnitPrivate = { clients: string[]; seatsOccupied: number };

/** Same rule as the database seat check: no start date counts as started. */
function isCurrent(l: OfficeLease, today: string): boolean {
  return (!l.start_date || l.start_date <= today) && (!l.end_date || l.end_date >= today);
}

export async function getOfficeModel(
  repo: OfficeModelRepository,
  projectId: string,
  opts: { withPrivate: boolean; today?: string },
): Promise<{ model: OfficeModel; privateByUnit: Record<string, UnitPrivate> | null } | null> {
  const model = await repo.loadModel(projectId);
  if (!model) return null;
  if (!opts.withPrivate) return { model, privateByUnit: null };

  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const privateByUnit: Record<string, UnitPrivate> = {};
  for (const l of await repo.listLeases(projectId)) {
    if (!isCurrent(l, today)) continue;
    const p = (privateByUnit[l.unit_id] ??= { clients: [], seatsOccupied: 0 });
    p.clients.push(l.client_name);
    p.seatsOccupied += l.seats ?? 0;
  }
  return { model, privateByUnit };
}
