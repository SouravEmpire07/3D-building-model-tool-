'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import { BUCKETS, projectPath, uniqueName } from '@/lib/storage';
import type { Project, ProjectDocument } from '@/types/db';
import FileUpload from './FileUpload';

/**
 * Project paperwork — approvals, the RERA certificate, the layout PDF.
 *
 * The files go into the PRIVATE `documents` bucket, so what is stored on the
 * row is the bucket PATH, not a URL. Public pages open them through
 * /api/docs/[id], which signs a 5-minute URL only after checking the project
 * is published. That is the whole reason a document is a row and not a link.
 */

const CATEGORIES = ['Approvals', 'Legal', 'Plans', 'Brochures', 'Other'];

interface Props {
  project: Project;
  documents: ProjectDocument[];
  canEdit: boolean;
}

export default function ProjectDocuments({ project, documents, canEdit }: Props) {
  const router = useRouter();
  const db = useMemo(() => createBrowserClient(), []);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [meta, setMeta] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(path: string) {
    const name = title.trim() || path.split('/').pop() || 'Document';
    setBusy(true);
    setError(null);
    const { error: e } = await db.from('project_documents').insert({
      project_id: project.id,
      company_id: project.company_id,
      title: name,
      category,
      meta: meta.trim() || null,
      file_url: path,
      display_order: documents.length,
    });
    setBusy(false);
    if (e) { setError(e.message); return; }
    setTitle('');
    setMeta('');
    router.refresh();
  }

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    const { error: e } = await db.from('project_documents').delete().eq('id', id);
    setBusy(false);
    if (e) { setError(e.message); return; }
    router.refresh();
  }

  const grouped = documents.reduce<Record<string, ProjectDocument[]>>((acc, d) => {
    const key = d.category ?? 'Other';
    (acc[key] ??= []).push(d);
    return acc;
  }, {});

  return (
    <div className="max-w-[720px]">
      <p className="text-[12.5px] text-[color:var(--color-muted)]">
        Public while the project is published. Each view is a short-lived signed link.
      </p>

      {documents.length === 0 ? (
        <p className="mt-4 text-[13.5px] text-[color:var(--color-muted)]">Nothing uploaded yet.</p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {Object.entries(grouped).map(([cat, list]) => (
            <div key={cat}>
              <p className="hd">{cat}</p>
              <ul className="mt-1.5 flex flex-col">
                {list.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center justify-between gap-3 border-b border-[color:var(--color-line-soft)] py-2"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-medium">{d.title}</span>
                      {d.meta && (
                        <span className="block text-[11.5px] text-[color:var(--color-muted)]">{d.meta}</span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      <a
                        href={`/api/docs/${d.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[12.5px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]"
                      >
                        Open
                      </a>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => remove(d.id)}
                          disabled={busy}
                          className="text-[12.5px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--ca-alert,#9c2b16)]"
                        >
                          Remove
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {canEdit && (
        <div className="mt-5 border-t border-[color:var(--color-line)] pt-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5">
              <span className="hd">Title</span>
              <input
                className="field"
                value={title}
                placeholder="RERA certificate"
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="hd">Category</span>
              <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="hd">Note</span>
              <input
                className="field"
                value={meta}
                placeholder="Issued Mar 2026"
                onChange={(e) => setMeta(e.target.value)}
              />
            </label>
          </div>

          <div className="mt-3">
            <FileUpload
              bucket={BUCKETS.documents}
              variant="file"
              label="Add a document"
              hint="PDF or image. It is added to the list as soon as it finishes."
              currentUrl={null}
              disabled={busy}
              path={(file) => projectPath(project.company_id, project.id, uniqueName(file))}
              onUploaded={(path) => { void add(path); }}
            />
          </div>

          {error && (
            <p role="status" className="mt-3 text-[12.5px] font-medium text-[color:var(--ca-alert,#9c2b16)]">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
