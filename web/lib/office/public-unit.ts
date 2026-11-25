import type { OfficeStatus } from '@/types/office';

/**
 * Public-facing unit rules (Phase 5). `asking_deposit` is a number of months of
 * rent (owner decision P8), so it reads as "6 months' rent", never as rupees.
 */
export function depositLabel(months: number | null): string | null {
  if (months == null) return null;
  if (months === 0) return 'None';
  return months === 1 ? "1 month's rent" : `${months} months' rent`;
}

/** Enquiries are open for available and notice-given units only (P7). */
export function isEnquiryOpen(status: OfficeStatus): boolean {
  return status === 'available' || status === 'notice';
}
