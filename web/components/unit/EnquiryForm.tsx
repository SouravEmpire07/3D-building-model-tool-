'use client';

import { useState } from 'react';

/** Kept in sync with app/api/enquiries/route.ts. */
const PHONE = /^[\d+][\d\s-]{7,17}$/;

interface Props {
  companyId: string;
  projectId?: string | null;
  unitId?: string | null;
  unitIdentifier?: string;
  /** The unit stopped taking enquiries while the form was open: keep the typing, refuse to send. */
  disabled?: boolean;
}

export default function EnquiryForm({ companyId, projectId, unitId, unitIdentifier, disabled = false }: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (disabled) return;
    setError(null);

    // Mirrors the server's own checks in app/api/enquiries/route.ts. Typing
    // "123" used to cost a round trip and a 400 before the buyer was told.
    // The server still validates — this only saves the trip.
    if (name.trim().length < 2 || name.trim().length > 80) {
      setError('Please enter your name.');
      return;
    }
    if (!PHONE.test(phone.trim())) {
      setError('Please enter a valid phone number, with the country code if you have one.');
      return;
    }

    setState('sending');
    const res = await fetch('/api/enquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyId, projectId, unitId, note,
        name: name.trim(), phone: phone.trim(),
        kind: unitId ? 'unit_enquiry' : 'callback',
      }),
    });
    if (!res.ok) {
      const b = await res.json().catch(() => ({}));
      setError(b.error ?? 'Something went wrong. Please try again.');
      setState('idle');
      return;
    }
    setState('done');
  }

  if (state === 'done') {
    return (
      <div className="panel p-5">
        <p className="text-[15px] font-semibold">Thanks — we&rsquo;ll be in touch.</p>
        <p className="mt-1 text-[13.5px] text-[color:var(--color-muted)]">
          Someone from the sales team will call you about{' '}
          {unitIdentifier ? <span className="mono">{unitIdentifier}</span> : 'your enquiry'}.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="panel flex flex-col gap-3.5 p-5">
      <div className="grid gap-3.5 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="hd">Your name</span>
          <input className="field" required autoComplete="name" value={name}
                 onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="hd">Phone</span>
          <input className="field mono" required inputMode="tel" autoComplete="tel" value={phone}
                 onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
        </label>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="hd">Anything to add</span>
        <textarea className="field" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="text-[13px] font-medium text-[color:var(--color-booked)]">{error}</p>}
      <button className="btn self-start" type="submit" disabled={disabled || state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Request a callback'}
      </button>
    </form>
  );
}
