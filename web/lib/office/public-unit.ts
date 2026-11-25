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

/**
 * What the public card's enquiry area shows (Phase 6, L8). A unit that closes for
 * enquiries while its form is open keeps the form — and the visitor's typing — but
 * it can no longer be sent.
 */
export function cardEnquiryMode(status: OfficeStatus, formOpen: boolean): 'button' | 'form' | 'form-closed' | 'closed' {
  const open = isEnquiryOpen(status);
  if (formOpen) return open ? 'form' : 'form-closed';
  return open ? 'button' : 'closed';
}
