import { isEnquiryOpen } from '@/lib/office/public-unit';
import type { ProjectKind } from '@/types/db';
import type { OfficeStatus } from '@/types/office';

/**
 * What an enquiry may name (Phase 5, decision P6). The route holds the service
 * role, so ids from the browser are checked here before anything is saved: the
 * project must belong to the company and be published, the unit must belong to
 * the project, and an office unit must be open for enquiries (P7). Pure — the
 * route fetches the rows and passes them in.
 */

export type EnquiryTargetRows = {
  project: { id: string; company_id: string; kind: ProjectKind; is_public: boolean } | null;
  unit: { id: string; project_id: string; office_status: OfficeStatus | null } | null;
};

export function validateEnquiryTarget(
  req: { companyId: string; projectId: string | null; unitId: string | null },
  rows: EnquiryTargetRows,
): boolean {
  if (!req.projectId) return !req.unitId;
  const p = rows.project;
  if (!p || p.id !== req.projectId || p.company_id !== req.companyId || !p.is_public) return false;
  if (!req.unitId) return true;
  const u = rows.unit;
  if (!u || u.id !== req.unitId || u.project_id !== p.id) return false;
  if (p.kind === 'managed_office') return u.office_status !== null && isEnquiryOpen(u.office_status);
  return true;
}

/**
 * True when one of the target lookups failed for a reason other than a
 * malformed id (22P02, "not a UUID"). The route then answers "try again"
 * (500) instead of refusing — a passing database hiccup must not turn a
 * genuine lead into "Malformed request." and lose it.
 */
export function enquiryLookupFailed(errors: ({ code?: string; message?: string } | null | undefined)[]): boolean {
  return errors.some((e) => !!e && e.code !== '22P02');
}
