import { LEASE_DOCS_MAX_BYTES, LEASE_DOCS_MIME, leaseDocPath, uniqueName } from '@/lib/storage';
import type { ActionResult, OfficeRentBasis } from '@/types/office';
import type { OfficeLeasesRepository } from '../repositories/office-leases.repository';
import { isRepoError, type RepoError } from '../repositories/office-projects.repository';
import { readable } from './office-editor.service';

/**
 * Rules for leases and lease documents (Phase 4, editors and above). The seat
 * check lives in the database (office_leases_check_seats); its sentence passes
 * through unchanged. No Supabase here.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BASES: OfficeRentBasis[] = ['per_seat_month', 'per_sqft_month'];

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
async function run(p: Promise<void | RepoError>): Promise<ActionResult<null>> {
  const r = await p;
  return isRepoError(r) ? fail(readable(r)) : { ok: true, data: null };
}
const text = (s: string | null | undefined, max = 200) => (s ?? '').trim().slice(0, max) || null;
const date = (s: string | null) => (s === null || s === '' ? null : s);

export type LeaseInput = {
  projectId: string; unitId: string; leaseId?: string; clientName: string; contactName: string; contactPhone: string;
  contactEmail: string; seats: number | null; startDate: string | null; endDate: string | null;
  lockInUntil: string | null; noticePeriodDays: number | null; noticeGivenOn: string | null;
  rentAmount: number | null; rentBasis: OfficeRentBasis | null; depositAmount: number | null; notes: string;
};

export async function saveLease(repo: OfficeLeasesRepository, i: LeaseInput): Promise<ActionResult<{ id: string }>> {
  const client = i.clientName.trim();
  if (!client || client.length > 120) return fail('Give the client a name (up to 120 characters).');
  const email = i.contactEmail.trim();
  if (email && !EMAIL.test(email)) return fail('That email address does not look right.');
  const [start, end, lockIn, notice] = [date(i.startDate), date(i.endDate), date(i.lockInUntil), date(i.noticeGivenOn)];
  for (const d of [start, end, lockIn, notice]) if (d !== null && !DATE.test(d)) return fail('Type dates as YYYY-MM-DD.');
  if (start && end && end < start) return fail('The end date is before the start date.');
  if (start && lockIn && lockIn < start) return fail('The lock-in ends before the lease starts.');
  for (const n of [i.seats, i.noticePeriodDays]) {
    if (n !== null && !(Number.isInteger(n) && n >= 0)) return fail('Seats and notice days are whole numbers of 0 or more.');
  }
  for (const m of [i.rentAmount, i.depositAmount]) {
    if (m !== null && !(Number.isFinite(m) && m >= 0)) return fail('Rent and deposit are amounts of 0 or more.');
  }
  if (i.rentBasis !== null && !BASES.includes(i.rentBasis)) return fail('Choose how the rent is quoted.');

  const r = await repo.saveLease({
    unit_id: i.unitId, client_name: client, contact_name: text(i.contactName), contact_phone: text(i.contactPhone, 40),
    contact_email: email || null, seats: i.seats, start_date: start, end_date: end, lock_in_until: lockIn,
    notice_period_days: i.noticePeriodDays, notice_given_on: notice, rent_amount: i.rentAmount,
    rent_basis: i.rentBasis, deposit_amount: i.depositAmount, notes: text(i.notes, 2000),
  }, i.leaseId);
  return isRepoError(r) ? fail(readable(r)) : { ok: true, data: { id: r.id } };
}

export async function endLease(repo: OfficeLeasesRepository, i: { projectId: string; leaseId: string; endDate: string }) {
  if (!DATE.test(i.endDate)) return fail('Type the end date as YYYY-MM-DD.');
  return run(repo.endLease(i.leaseId, i.endDate));
}

/**
 * Deleting a lease removes its document FILES first: the document rows cascade
 * with the lease, but storage does not, and a file without a row could never be
 * seen or deleted from the app again. If the files cannot be removed, the lease
 * stays.
 */
export async function deleteLease(repo: OfficeLeasesRepository, i: { projectId: string; leaseId: string }) {
  const paths = await repo.listLeaseFilePaths(i.leaseId);
  if (isRepoError(paths)) return fail(readable(paths));
  if (paths.length > 0) {
    const removed = await repo.removeFiles(paths);
    if (isRepoError(removed)) return fail(readable(removed));
  }
  return run(repo.deleteLease(i.leaseId));
}

/**
 * The project and company of a lease, checked against the project the caller is working in. Both come from the
 * lease itself (as the caller can see it), never from what the browser sent: a file must land in, and a row must
 * describe, the lease's own folder, or its project's editors could not open it.
 */
async function ownLease(repo: OfficeLeasesRepository, projectId: string, leaseId: string) {
  const owner = await repo.leaseOwner(leaseId);
  return owner && owner.projectId === projectId ? owner : null;
}

export async function prepareDocumentUpload(
  repo: OfficeLeasesRepository,
  i: { projectId: string; leaseId: string; fileName: string; contentType: string; size: number },
): Promise<ActionResult<{ path: string; token: string }>> {
  if (!LEASE_DOCS_MIME.test(i.contentType)) return fail('Lease documents must be a PDF or an image (PNG, JPEG, WebP).');
  if (!(i.size > 0) || i.size > LEASE_DOCS_MAX_BYTES) return fail('Lease documents must be under 50 MB.');
  const owner = await ownLease(repo, i.projectId, i.leaseId);
  if (!owner) return fail('That lease does not belong to this project.');
  const path = leaseDocPath(owner.companyId, owner.projectId, i.leaseId, uniqueName({ name: i.fileName, type: i.contentType }));
  const r = await repo.signUpload(path);
  return isRepoError(r) ? fail(readable(r)) : { ok: true, data: r };
}

export async function addDocument(
  repo: OfficeLeasesRepository,
  i: { projectId: string; leaseId: string; path: string; displayName: string },
): Promise<ActionResult<{ id: string }>> {
  const name = i.displayName.trim().slice(0, 200);
  if (!name) return fail('Give the document a name.');
  const owner = await ownLease(repo, i.projectId, i.leaseId);
  if (!owner) return fail('That lease does not belong to this project.');
  if (!i.path.startsWith(`${owner.companyId}/${owner.projectId}/${i.leaseId}/`)) return fail('That file does not belong to this lease.');
  const r = await repo.addDocument(i.leaseId, i.path, name);
  return isRepoError(r) ? fail(readable(r)) : { ok: true, data: { id: r.id } };
}

export async function deleteDocument(repo: OfficeLeasesRepository, i: { projectId: string; documentId: string }) {
  return run(repo.deleteDocument(i.documentId));
}
