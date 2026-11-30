import { businessToday } from '@/lib/business-day';
import { isCurrentLease, statusAdvice, type Advice } from '@/lib/office/status-advice';
import type { OfficeLease, OfficeModel } from '@/types/office';
import type { OfficeModelRepository } from '../repositories/office-model.repository';

/**
 * What the viewer gets. Lease-derived facts (clients, seats occupied, the status
 * suggestion) are kept OUT of the model and returned separately, only when the
 * caller is allowed to see leases, so the public page can never carry them by
 * accident.
 */

export type UnitPrivate = { clients: string[]; seatsOccupied: number; advice: Advice };

export async function getOfficeModel(
  repo: OfficeModelRepository,
  projectId: string,
  opts: { withPrivate: boolean; today?: string },
): Promise<{ model: OfficeModel; privateByUnit: Record<string, UnitPrivate> | null } | null> {
  const model = await repo.loadModel(projectId);
  if (!model) return null;
  if (!opts.withPrivate) return { model, privateByUnit: null };

  const today = opts.today ?? businessToday();
  const leases = await repo.listLeases(projectId);
  const byUnit = new Map<string, OfficeLease[]>();
  for (const l of leases) byUnit.set(l.unit_id, [...(byUnit.get(l.unit_id) ?? []), l]);

  const privateByUnit: Record<string, UnitPrivate> = {};
  const facts = (unitId: string) => (privateByUnit[unitId] ??= { clients: [], seatsOccupied: 0, advice: null });
  for (const l of leases) {
    if (!isCurrentLease(l, today)) continue;
    const p = facts(l.unit_id);
    p.clients.push(l.client_name);
    p.seatsOccupied += l.seats ?? 0;
  }
  // Every office unit gets its suggestion, including units with no lease at all
  // (an "occupied" unit with no lease is exactly what should be flagged).
  for (const o of model.officeUnits ?? []) {
    const advice = statusAdvice(o.office_status, o.seat_capacity, byUnit.get(o.unit_id) ?? [], today);
    if (advice || privateByUnit[o.unit_id]) facts(o.unit_id).advice = advice;
  }
  return { model, privateByUnit };
}
