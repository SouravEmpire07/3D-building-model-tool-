'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import type { Company } from '@/types/db';

export default function CompanyForm({ company, canEdit }: { company: Company; canEdit: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(company.name);
  const [legal, setLegal] = useState(company.legal_name ?? '');
  const [tagline, setTagline] = useState(company.tagline ?? '');
  const [locality, setLocality] = useState(company.locality ?? '');
  const [area, setArea] = useState(company.area ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null); setSaved(false);
    const { error: err } = await createBrowserClient().from('companies').update({
      name: name.trim(),
      legal_name: legal.trim() || null,
      tagline: tagline.trim() || null,
      locality: locality.trim() || null,
      area: area.trim() || null,
    }).eq('id', company.id);
    setSaving(false);
    if (err) { setError(err.message); return; }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="panel flex flex-col gap-3.5 p-4 sm:p-5">
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label="Name">
          <input className="field" value={name} disabled={!canEdit}
                 onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Legal name">
          <input className="field" value={legal} disabled={!canEdit}
                 onChange={(e) => setLegal(e.target.value)} />
        </Field>
      </div>
      <Field label="Tagline" hint="Shown under your name on the public site">
        <input className="field" value={tagline} disabled={!canEdit}
               onChange={(e) => setTagline(e.target.value)} />
      </Field>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label="Locality"><input className="field" value={locality} disabled={!canEdit}
               onChange={(e) => setLocality(e.target.value)} /></Field>
        <Field label="Area"><input className="field" value={area} disabled={!canEdit}
               onChange={(e) => setArea(e.target.value)} /></Field>
      </div>
      {error && <p className="text-[13px] font-medium text-[color:var(--color-booked)]">{error}</p>}
      {canEdit ? (
        <div className="flex items-center gap-3">
          <button className="btn self-start" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          {saved && <span className="text-[13px] text-[color:var(--color-accent)]">Saved</span>}
        </div>
      ) : (
        <p className="text-[12.5px] text-[color:var(--color-muted)]">
          Only the account owner can change these.
        </p>
      )}
    </form>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="hd">{label}</span>
      {children}
      {hint && <span className="text-[11.5px] text-[color:var(--color-muted)]">{hint}</span>}
    </label>
  );
}
