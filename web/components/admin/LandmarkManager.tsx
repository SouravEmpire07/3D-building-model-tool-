'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import type { Landmark } from '@/types/db';

const LandmarkPicker = dynamic(() => import('./LandmarkPicker'), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-[color:var(--color-paper-2)]" />,
});

/** Keys the public map reads to choose a glyph. Keep in sync with the map. */
export const LANDMARK_ICONS: { value: string; label: string }[] = [
  { value: 'school', label: 'School' },
  { value: 'college', label: 'College' },
  { value: 'hospital', label: 'Hospital' },
  { value: 'metro', label: 'Metro' },
  { value: 'railway', label: 'Railway' },
  { value: 'airport', label: 'Airport' },
  { value: 'mall', label: 'Mall' },
  { value: 'market', label: 'Market' },
  { value: 'park', label: 'Park' },
  { value: 'tech_park', label: 'Tech park' },
  { value: 'office', label: 'Office' },
  { value: 'highway', label: 'Highway' },
  { value: 'temple', label: 'Place of worship' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'bank', label: 'Bank' },
];

interface Props {
  companyId: string;
  landmarks: Landmark[];
  centre: [number, number];
  maptilerKey: string;
  canEdit: boolean;
}

type Draft = { name: string; icon: string; latitude: string; longitude: string };

const EMPTY: Draft = { name: '', icon: 'school', latitude: '', longitude: '' };

export default function LandmarkManager({
  companyId, landmarks, centre, maptilerKey, canEdit,
}: Props) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lat = Number(draft.latitude);
  const lng = Number(draft.longitude);
  const placed = draft.latitude !== '' && draft.longitude !== '' && !Number.isNaN(lat) && !Number.isNaN(lng);

  const pins = useMemo(() => {
    const saved = landmarks
      .filter((l) => l.id !== editingId)
      .map((l) => ({ id: l.id, name: l.name, latitude: l.latitude, longitude: l.longitude }));
    return placed
      ? [...saved, { id: '__draft', name: draft.name || 'New landmark', latitude: lat, longitude: lng, draft: true }]
      : saved;
  }, [landmarks, editingId, placed, lat, lng, draft.name]);

  function startEdit(l: Landmark) {
    setEditingId(l.id);
    setError(null);
    setDraft({
      name: l.name,
      icon: l.icon ?? 'school',
      latitude: String(l.latitude),
      longitude: String(l.longitude),
    });
  }

  function reset() {
    setEditingId(null);
    setDraft(EMPTY);
    setError(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    const name = draft.name.trim();
    if (!name) { setError('Give the landmark a name.'); return; }
    if (!placed) { setError('Click the map to place it.'); return; }

    setBusy(true);
    setError(null);
    const db = createBrowserClient();
    const row = { company_id: companyId, name, icon: draft.icon, latitude: lat, longitude: lng };
    const res = editingId
      ? await db.from('landmarks').update(row).eq('id', editingId)
      : await db.from('landmarks').insert(row);
    setBusy(false);
    if (res.error) { setError(res.error.message); return; }
    reset();
    router.refresh();
  }

  async function remove(id: string) {
    if (!canEdit) return;
    setBusy(true);
    setError(null);
    const db = createBrowserClient();
    const { error: e } = await db.from('landmarks').delete().eq('id', id);
    setBusy(false);
    if (e) { setError(e.message); return; }
    if (editingId === id) reset();
    router.refresh();
  }

  return (
    <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        {canEdit && (
          <form onSubmit={save} className="panel p-5">
            <h2 className="text-[15px] font-semibold tracking-tight">
              {editingId ? 'Edit landmark' : 'Add a landmark'}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[color:var(--color-muted)]">
              Click the map to place it. Landmarks are shared by every project in the company.
            </p>

            <label className="mt-4 flex flex-col gap-1.5">
              <span className="hd">Name</span>
              <input
                className="field"
                value={draft.name}
                maxLength={80}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>

            <label className="mt-3 flex flex-col gap-1.5">
              <span className="hd">Kind</span>
              <select
                className="field"
                value={draft.icon}
                onChange={(e) => setDraft({ ...draft, icon: e.target.value })}
              >
                {LANDMARK_ICONS.map((i) => (
                  <option key={i.value} value={i.value}>{i.label}</option>
                ))}
              </select>
            </label>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1.5">
                <span className="hd">Latitude</span>
                <input
                  className="field mono"
                  inputMode="decimal"
                  value={draft.latitude}
                  onChange={(e) => setDraft({ ...draft, latitude: e.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="hd">Longitude</span>
                <input
                  className="field mono"
                  inputMode="decimal"
                  value={draft.longitude}
                  onChange={(e) => setDraft({ ...draft, longitude: e.target.value })}
                />
              </label>
            </div>

            <div className="mt-4 flex items-center gap-2.5">
              <button className="btn" type="submit" disabled={busy}>
                {busy ? 'Saving…' : editingId ? 'Save changes' : 'Add landmark'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={reset}
                  className="text-[13px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]"
                >
                  Cancel
                </button>
              )}
            </div>

            {error && (
              <p className="mt-3 rounded-md bg-[#fdecec] px-3 py-2 text-[13px] font-medium text-[color:var(--color-booked)]">
                {error}
              </p>
            )}
          </form>
        )}

        <section>
          <h2 className="hd mb-2.5">{landmarks.length} landmark{landmarks.length === 1 ? '' : 's'}</h2>
          {landmarks.length === 0 ? (
            <p className="text-[13.5px] text-[color:var(--color-muted)]">
              None yet. Nearby schools, metro stations and workplaces are what a buyer
              actually asks about — they appear on the map with the distance from each project.
            </p>
          ) : (
            <ul className="flex flex-col">
              {landmarks.map((l) => (
                <li
                  key={l.id}
                  className={`flex items-center justify-between gap-3 border-b border-[color:var(--color-line-soft)] py-2.5 ${
                    editingId === l.id ? 'bg-[color:var(--color-paper-2)]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => canEdit && startEdit(l)}
                    className="min-w-0 flex-1 text-left"
                    disabled={!canEdit}
                  >
                    <p className="truncate text-[13.5px] font-medium">{l.name}</p>
                    <p className="mono mt-0.5 text-[11.5px] text-[color:var(--color-muted)]">
                      {LANDMARK_ICONS.find((i) => i.value === l.icon)?.label ?? l.icon ?? '—'}
                      {' · '}
                      {Number(l.latitude).toFixed(4)}, {Number(l.longitude).toFixed(4)}
                    </p>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => remove(l.id)}
                      disabled={busy}
                      className="shrink-0 text-[12.5px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--color-booked)]"
                    >
                      Delete
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="panel h-[560px] overflow-hidden p-0">
        {maptilerKey ? (
          <LandmarkPicker
            maptilerKey={maptilerKey}
            centre={centre}
            pins={pins}
            selectedId={editingId}
            onPick={(la, ln) =>
              canEdit && setDraft((d) => ({ ...d, latitude: la.toFixed(6), longitude: ln.toFixed(6) }))
            }
            onSelect={(id) => {
              const found = landmarks.find((l) => l.id === id);
              if (found && canEdit) startEdit(found);
            }}
          />
        ) : (
          <p className="p-6 text-[13.5px] text-[color:var(--color-muted)]">
            Set NEXT_PUBLIC_MAPTILER_KEY to place landmarks on a map. You can still type
            coordinates by hand.
          </p>
        )}
      </div>
    </div>
  );
}
