'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PASSWORD_MIN } from '@/lib/password';

import localFont from 'next/font/local';

/**
 * This screen sits OUTSIDE the admin shell (proxy.ts pins a member here before
 * the shell can render), so it loads the brand faces itself — otherwise the one
 * screen a new client is forced through is the one screen off-brand.
 */
const rethinkSans = localFont({
  src: [
    { path: '../../../../assets/fonts/RethinkSans-VariableFont_wght.ttf', weight: '400 800', style: 'normal' },
  ],
  variable: '--ca-font-sans',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
});


/**
 * The form only reports what the server decided. Every rule that matters —
 * minimum length, the current password being right, clearing
 * must_change_password — is enforced in /api/admin/change-password, in one
 * request, so a password can never be set without the flag being cleared and
 * the flag can never be cleared without a password being set.
 */
export default function ChangePasswordForm({ email, forced }: { email: string; forced: boolean }) {
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (next !== confirm) { setError('Those two passwords do not match.'); return; }
    setError(null);
    setSaving(true);

    const res = await fetch('/api/admin/change-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    });
    const body = await res.json().catch(() => ({}));
    setSaving(false);

    if (!res.ok) { setError(body.error ?? 'Could not change the password.'); return; }

    setCurrent(''); setNext(''); setConfirm('');
    // Straight out: the flag is clear now, so /admin resolves to this member's
    // real landing page instead of bouncing back here.
    router.push('/admin');
    router.refresh();
  }

  return (
    <main className={`ca-shell ${rethinkSans.variable} grid min-h-dvh place-items-center px-5 py-12`}>
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400..600&display=swap"
      />
      <div className="w-full max-w-[400px]">
        <div className="mb-7">
          <p className="mono text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--color-accent)]">
            BookSFT
          </p>
          <h1 className="ca-title mt-2">
            {forced ? 'Choose your password' : 'Change your password'}
          </h1>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[color:var(--color-muted)]">
            {forced
              ? 'Your account uses a temporary password that somebody else has seen. Replace it before you continue.'
              : 'Signed in as '}
            {!forced && <span className="mono">{email}</span>}
          </p>
        </div>

        <div className="panel p-5">
          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className="hd">{forced ? 'Temporary password' : 'Current password'}</span>
              <input
                className="field" type="password" required autoComplete="current-password"
                value={current} onChange={(e) => setCurrent(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="hd">New password</span>
              <input
                className="field" type="password" required autoComplete="new-password"
                minLength={PASSWORD_MIN}
                value={next} onChange={(e) => setNext(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="hd">Confirm new password</span>
              <input
                className="field" type="password" required autoComplete="new-password"
                minLength={PASSWORD_MIN}
                value={confirm} onChange={(e) => setConfirm(e.target.value)}
              />
            </label>

            <p className="text-[12px] text-[color:var(--color-muted)]">
              At least {PASSWORD_MIN} characters. Nobody can email you a reset link, so store it
              somewhere you will find it again.
            </p>

            {error && (
              <p className="text-[13px] font-medium text-[color:var(--ca-alert)]">{error}</p>
            )}

            <button className="btn mt-1" type="submit" disabled={saving}>
              {saving ? 'Saving…' : forced ? 'Set password and continue' : 'Change password'}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
