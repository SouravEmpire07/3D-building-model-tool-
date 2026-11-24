'use client';

import { useRef, useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';
import { safeAction } from '@/lib/office/safe-action';
import { LEASE_DOCS_BUCKET } from '@/lib/storage';
import {
  addDocumentAction, deleteDocumentAction, prepareDocumentUploadAction,
} from '@/server/office/actions/office-leases.actions';
import type { OfficeLeaseDocument } from '@/types/office';

/**
 * A lease's documents (editors and above). Upload: the server signs an upload
 * URL with the caller's own session (lease-documents storage policies decide),
 * the browser uploads straight to Supabase, then the row is saved. Open: the
 * staff-only link /api/admin/office-docs/{id}.
 */
export default function LeaseDocuments({
  projectId, companyId, leaseId, documents, onSaved, onError,
}: {
  projectId: string;
  companyId: string;
  leaseId: string;
  documents: OfficeLeaseDocument[];
  onSaved(msg: string): void;
  onError(msg: string): void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    try {
      const signed = await safeAction(prepareDocumentUploadAction({
        projectId, companyId, leaseId, fileName: file.name, contentType: file.type, size: file.size,
      }));
      if (!signed.ok) { onError(signed.error); return; }
      const { error } = await createBrowserClient().storage
        .from(LEASE_DOCS_BUCKET).uploadToSignedUrl(signed.data.path, signed.data.token, file, { contentType: file.type });
      if (error) { onError('The upload did not finish. Try again.'); return; }
      const saved = await safeAction(addDocumentAction({ projectId, leaseId, path: signed.data.path, displayName: file.name }));
      if (saved.ok) onSaved('Document added.'); else onError(saved.error);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="pj-label">Documents</span>
      {documents.length === 0 && <span className="pj-micro">None yet.</span>}
      {documents.map((d) => (
        <div key={d.id} className="oe-list-row">
          <a className="pj-link flex-1 truncate" href={`/api/admin/office-docs/${d.id}`} target="_blank" rel="noopener">{d.display_name}</a>
          {confirm === d.id ? (
            <button type="button" className="pj-btn pj-btn-sm pj-btn-danger" disabled={busy}
              onClick={async () => {
                setBusy(true);
                const r = await safeAction(deleteDocumentAction({ projectId, documentId: d.id }));
                setBusy(false);
                setConfirm(null);
                if (r.ok) onSaved('Document deleted.'); else onError(r.error);
              }}>
              Delete file
            </button>
          ) : (
            <button type="button" className="pj-btn pj-btn-sm pj-btn-quiet" onClick={() => setConfirm(d.id)}>Delete</button>
          )}
        </div>
      ))}
      <div>
        <input ref={input} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only"
          aria-label="Upload a lease document" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        <button type="button" className="pj-btn pj-btn-sm" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Uploading…' : 'Upload a document'}
        </button>
      </div>
    </div>
  );
}
