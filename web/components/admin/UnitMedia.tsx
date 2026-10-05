'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';
import { BUCKETS, uniqueName, unitPath } from '@/lib/storage';
import type { Unit, UnitDocument, UnitImage } from '@/types/db';
import FileUpload from './FileUpload';

/**
 * Photos and paperwork for one unit.
 *
 * Loaded on demand rather than with the floor: a 40-unit floor would otherwise
 * fetch media for every row nobody opens. Photos go to the public `media`
 * bucket under unique names (they accumulate, so they must never overwrite each
 * other); documents go to the PRIVATE `documents` bucket and are read publicly
 * only through /api/docs/[id].
 */
export default function UnitMedia({ unit }: { unit: Unit }) {
  const db = useMemo(() => createBrowserClient(), []);
  const [images, setImages] = useState<UnitImage[]>([]);
  const [docs, setDocs] = useState<UnitDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [docName, setDocName] = useState('');

  const load = useCallback(async () => {
    const [imgRes, docRes] = await Promise.all([
      db.from('unit_images').select('*').eq('unit_id', unit.id).order('display_order'),
      db.from('unit_documents').select('*').eq('unit_id', unit.id).order('created_at'),
    ]);
    setImages((imgRes.data as UnitImage[] | null) ?? []);
    setDocs((docRes.data as UnitDocument[] | null) ?? []);
    setLoading(false);
  }, [db, unit.id]);

  useEffect(() => { void load(); }, [load]);

  async function addImage(url: string) {
    const { error: e } = await db.from('unit_images').insert({
      unit_id: unit.id,
      company_id: unit.company_id,
      image_url: url,
      display_order: images.length,
    });
    if (e) { setError(e.message); return; }
    setError(null);
    void load();
  }

  async function removeImage(id: string) {
    const { error: e } = await db.from('unit_images').delete().eq('id', id);
    if (e) { setError(e.message); return; }
    void load();
  }

  async function move(img: UnitImage, delta: number) {
    const ordered = [...images].sort((a, b) => a.display_order - b.display_order);
    const i = ordered.findIndex((x) => x.id === img.id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ordered.length) return;
    const a = ordered[i];
    const b = ordered[j];
    const { error: e } = await db.from('unit_images').upsert([
      { ...a, display_order: b.display_order },
      { ...b, display_order: a.display_order },
    ]);
    if (e) { setError(e.message); return; }
    void load();
  }

  async function addDoc(path: string) {
    const name = docName.trim() || path.split('/').pop() || 'Document';
    const { error: e } = await db.from('unit_documents').insert({
      unit_id: unit.id,
      company_id: unit.company_id,
      display_name: name,
      file_url: path,
    });
    if (e) { setError(e.message); return; }
    setDocName('');
    setError(null);
    void load();
  }

  async function removeDoc(id: string) {
    const { error: e } = await db.from('unit_documents').delete().eq('id', id);
    if (e) { setError(e.message); return; }
    void load();
  }

  if (loading) {
    return <p className="text-[12px] text-[color:var(--color-muted)]">Loading media…</p>;
  }

  const ordered = [...images].sort((a, b) => a.display_order - b.display_order);

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p className="rounded bg-[#fdecec] px-2.5 py-1.5 text-[12px] font-medium text-[color:var(--color-booked)]">
          {error}
        </p>
      )}

      <div>
        <p className="hd">Photos</p>
        {ordered.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {ordered.map((img, i) => (
              <li
                key={img.id}
                className="w-[104px] overflow-hidden rounded-md border border-[color:var(--color-line)] bg-white"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.image_url}
                  alt=""
                  className="block h-[68px] w-full object-cover"
                />
                <div className="flex items-center justify-between px-1 py-0.5">
                  <span className="flex gap-0.5">
                    <button
                      type="button"
                      onClick={() => move(img, -1)}
                      disabled={i === 0}
                      className="px-1 text-[11px] text-[color:var(--color-muted)] disabled:opacity-30"
                      aria-label="Move earlier"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={() => move(img, 1)}
                      disabled={i === ordered.length - 1}
                      className="px-1 text-[11px] text-[color:var(--color-muted)] disabled:opacity-30"
                      aria-label="Move later"
                    >
                      →
                    </button>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeImage(img.id)}
                    className="px-1 text-[11px] text-[color:var(--color-muted)] hover:text-[color:var(--color-booked)]"
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2">
          <FileUpload
            bucket={BUCKETS.media}
            variant="file"
            label="Add a photo"
            currentUrl={null}
            cacheBust={false}
            path={(file) => unitPath(unit.company_id, unit.id, uniqueName(file))}
            onUploaded={(url) => { void addImage(url); }}
          />
        </div>
      </div>

      <div>
        <p className="hd">Documents</p>
        {docs.length > 0 && (
          <ul className="mt-1.5 flex flex-col">
            {docs.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between gap-3 border-b border-[color:var(--color-line-soft)] py-1.5"
              >
                <span className="truncate text-[12.5px]">{d.display_name}</span>
                <span className="flex shrink-0 items-center gap-2.5">
                  <a
                    href={`/api/docs/${d.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[12px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]"
                  >
                    Open
                  </a>
                  <button
                    type="button"
                    onClick={() => removeDoc(d.id)}
                    className="text-[12px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--color-booked)]"
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <label className="mt-2 flex flex-col gap-1">
          <span className="hd">Name (optional)</span>
          <input
            className="field"
            value={docName}
            placeholder="Allotment letter"
            onChange={(e) => setDocName(e.target.value)}
          />
        </label>
        <div className="mt-2">
          <FileUpload
            bucket={BUCKETS.documents}
            variant="file"
            label="Add a document"
            currentUrl={null}
            path={(file) => unitPath(unit.company_id, unit.id, uniqueName(file))}
            onUploaded={(path) => { void addDoc(path); }}
          />
        </div>
      </div>
    </div>
  );
}
