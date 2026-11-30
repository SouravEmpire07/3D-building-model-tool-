import type { SupabaseClient } from '@supabase/supabase-js';
import { LEASE_DOCS_BUCKET } from '@/lib/storage';
import type { Database } from '@/types/db';
import type { OfficeLeaseDocument, OfficeRentBasis } from '@/types/office';
import type { RepoError } from './office-projects.repository';

/**
 * Lease and lease-document reads/writes (Phase 4). Editors and above only: RLS
 * on office_leases / office_lease_documents and the lease-documents storage
 * policies refuse everyone else. Storage is signed with the CALLER's session —
 * the service-role key is never used here.
 */

export type LeaseRow = {
  unit_id: string; client_name: string; contact_name: string | null; contact_phone: string | null;
  contact_email: string | null; seats: number | null; start_date: string | null; end_date: string | null;
  lock_in_until: string | null; notice_period_days: number | null; notice_given_on: string | null;
  rent_amount: number | null; rent_basis: OfficeRentBasis | null; deposit_amount: number | null; notes: string | null;
};

type Done = void | RepoError;

export type OfficeLeasesRepository = {
  saveLease(row: LeaseRow, leaseId?: string): Promise<{ id: string } | RepoError>;
  endLease(leaseId: string, endDate: string): Promise<Done>;
  deleteLease(leaseId: string): Promise<Done>;
  /** Storage paths of a lease's documents (their rows cascade with the lease; the files do not). */
  listLeaseFilePaths(leaseId: string): Promise<string[] | RepoError>;
  /**
   * Removes files from lease-documents with the caller's session. A file already gone counts as removed; a file
   * still there afterwards (a storage policy said no) is a refusal.
   */
  removeFiles(paths: string[]): Promise<Done>;
  /** The project and company a lease belongs to, as the caller can see it (null when it cannot). */
  leaseOwner(leaseId: string): Promise<{ projectId: string; companyId: string } | null>;
  signUpload(path: string): Promise<{ path: string; token: string } | RepoError>;
  addDocument(leaseId: string, path: string, displayName: string): Promise<{ id: string } | RepoError>;
  deleteDocument(documentId: string): Promise<Done>;
  listLeaseDocuments(projectId: string): Promise<OfficeLeaseDocument[]>;
};

const NO_ROWS: RepoError = { code: '42501', message: 'no rows changed' };
const err = (e: { code?: string; message: string } | null, fallback: string): RepoError =>
  ({ code: e?.code, message: e?.message || fallback });

export function officeLeasesRepository(db: SupabaseClient<Database>): OfficeLeasesRepository {
  return {
    async saveLease(row, leaseId) {
      const q = leaseId
        ? db.from('office_leases').update(row).eq('id', leaseId).select('id')
        : db.from('office_leases').insert(row).select('id');
      const { data, error } = await q;
      if (error) return err(error, 'Could not save the lease.');
      if (!data || data.length === 0) return NO_ROWS;
      return { id: (data[0] as { id: string }).id };
    },
    async endLease(leaseId, endDate) {
      const { data, error } = await db.from('office_leases').update({ end_date: endDate }).eq('id', leaseId).select('id');
      if (error) return err(error, 'Could not end the lease.');
      if (!data || data.length === 0) return NO_ROWS;
    },
    async deleteLease(leaseId) {
      const { data, error } = await db.from('office_leases').delete().eq('id', leaseId).select('id');
      if (error) return err(error, 'Could not delete the lease.');
      if (!data || data.length === 0) return NO_ROWS;
    },
    async listLeaseFilePaths(leaseId) {
      const { data, error } = await db.from('office_lease_documents').select('file_path').eq('lease_id', leaseId);
      // An unreadable list must not read as "no files": the lease would go and its files would stay forever.
      if (error) return err(error as { code?: string; message: string }, 'Could not read the lease documents.');
      return ((data as { file_path: string }[] | null) ?? []).map((d) => d.file_path);
    },
    async removeFiles(paths) {
      if (paths.length === 0) return;
      const { data, error } = await db.storage.from(LEASE_DOCS_BUCKET).remove(paths);
      if (error) return err(error as { message: string }, 'Could not delete the lease files.');
      // Storage answers with what it removed. A path missing from that answer is either already gone (fine) or
      // still there because a policy refused (not fine): look in its folder to tell which.
      const gone = new Set(((data ?? []) as { name: string }[]).map((o) => o.name));
      const left = paths.filter((p) => !gone.has(p));
      for (const dir of new Set(left.map((p) => p.slice(0, p.lastIndexOf('/'))))) {
        const listed = await db.storage.from(LEASE_DOCS_BUCKET).list(dir, { limit: 1000 });
        if (listed.error) return err(listed.error as { message: string }, 'Could not check the lease files.');
        const there = new Set(((listed.data ?? []) as { name: string }[]).map((f) => `${dir}/${f.name}`));
        if (left.some((p) => there.has(p))) return NO_ROWS;
      }
    },
    async leaseOwner(leaseId) {
      const { data } = await db.from('office_leases').select('project_id, company_id').eq('id', leaseId).maybeSingle();
      if (!data) return null;
      const row = data as { project_id: string; company_id: string };
      return { projectId: row.project_id, companyId: row.company_id };
    },
    async signUpload(path) {
      const { data, error } = await db.storage.from(LEASE_DOCS_BUCKET).createSignedUploadUrl(path);
      if (error || !data) return err(error as { message: string } | null, 'Could not prepare the upload.');
      return { path: data.path, token: data.token };
    },
    async addDocument(leaseId, path, displayName) {
      const { data, error } = await db.from('office_lease_documents')
        .insert({ lease_id: leaseId, file_path: path, display_name: displayName }).select('id');
      if (error) return err(error, 'Could not save the document.');
      if (!data || data.length === 0) return NO_ROWS;
      return { id: (data[0] as { id: string }).id };
    },
    async deleteDocument(documentId) {
      const { data: doc } = await db.from('office_lease_documents').select('file_path').eq('id', documentId).maybeSingle();
      if (!doc) return NO_ROWS;
      const removed = await db.storage.from(LEASE_DOCS_BUCKET).remove([doc.file_path as string]);
      if (removed.error) return err(removed.error as { message: string }, 'Could not delete the file.');
      const { data, error } = await db.from('office_lease_documents').delete().eq('id', documentId).select('id');
      if (error) return err(error, 'Could not delete the document.');
      if (!data || data.length === 0) return NO_ROWS;
    },
    async listLeaseDocuments(projectId) {
      const out: OfficeLeaseDocument[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from('office_lease_documents').select('*')
          .eq('project_id', projectId).order('id').range(from, from + 999);
        if (error) throw error;
        const rows = (data as OfficeLeaseDocument[] | null) ?? [];
        out.push(...rows);
        if (rows.length < 1000) return out;
      }
    },
  };
}
