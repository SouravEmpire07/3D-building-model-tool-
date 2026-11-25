import type { OfficeModel } from '@/types/office';

export type OfficeAvailability = {
  total: number;
  availableUnits: number;
  availableSqft: number;
  noticeUnits: number;
  noticeSqft: number;
};

/**
 * The landing-page summary for a managed office (decision P11): "available
 * now" and "becoming available" (notice given) are counted separately, each
 * with its area. Public facts only (unit area + office status).
 */
export function officeAvailability(model: Pick<OfficeModel, 'units' | 'officeUnits'>): OfficeAvailability {
  const status = new Map(model.officeUnits.map((o) => [o.unit_id, o.office_status]));
  let availableUnits = 0, availableSqft = 0, noticeUnits = 0, noticeSqft = 0;
  for (const u of model.units) {
    const s = status.get(u.id);
    const area = Number(u.area_sqft) || 0;
    if (s === 'available') { availableUnits++; availableSqft += area; }
    else if (s === 'notice') { noticeUnits++; noticeSqft += area; }
  }
  return {
    total: model.units.length,
    availableUnits, availableSqft: Math.round(availableSqft),
    noticeUnits, noticeSqft: Math.round(noticeSqft),
  };
}
