'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createBrowserClient } from '@/lib/supabase/client';

type Step = 'email' | 'code' | 'password';

/**
 * Three steps: email → recovery code → new password.
 *
 * The code is required for EVERY member, including any account with
 * otp_bypass set. The login bypass is safe because it still needs the
 * password; skipping the code on a password RESET would let anyone with
 * access to the inbox take the account over.
 */
export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createBrowserClient();
    const { error: err } = await supabase.auth.resetPasswordForEmail(email);
    setLoading(false);
    // Deliberately not distinguishing unknown addresses — that would leak
    // which emails have accounts.
    if (err) { setError(err.message); return; }
    setStep('code');
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6) return;
    setError(null);
    setLoading(true);
    const supabase = createBrowserClient();
    const { error: err } = await supabase.auth.verifyOtp({
      email, token: code, type: 'recovery',
    });
    setLoading(false);
    if (err) { setError('Incorrect or expired code.'); setCode(''); return; }
    setStep('password');
  }

  async function setNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 10) { setError('Use at least 10 characters.'); return; }
    if (password !== confirm) { setError('Those two passwords do not match.'); return; }
    setError(null);
    setLoading(true);
    const supabase = createBrowserClient();
    const { error: err } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (err) { setError(err.message); return; }
    router.push('/admin/projects');
    router.refresh();
  }

  const title =
    step === 'email' ? 'Reset password' : step === 'code' ? 'Check your email' : 'Choose a password';
  const blurb =
    step === 'email' ? 'We’ll email you a 6-digit code.'
      : step === 'code' ? `We sent a code to ${email}.`
        : 'At least 10 characters.';

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-12">
      <div className="w-full max-w-[380px]">
        <div className="mb-7">
          <p className="mono text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--color-accent)]">
            BookSFT
          </p>
          <h1 className="mt-2 text-[26px] font-bold leading-tight tracking-tight">{title}</h1>
          <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">{blurb}</p>
        </div>

        <div className="panel p-5">
          {step === 'email' && (
            <form onSubmit={sendCode} className="flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="hd">Email</span>
                <input className="field" type="email" required autoComplete="email"
                       value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              {error && <p className="text-[13px] font-medium text-[color:var(--color-booked)]">{error}</p>}
              <button className="btn mt-1" type="submit" disabled={loading}>
                {loading ? 'Sending…' : 'Send code'}
              </button>
            </form>
          )}

          {step === 'code' && (
            <form onSubmit={verify} className="flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="hd">Recovery code</span>
                <input className="field mono text-center text-[20px] tracking-[0.4em]"
                       inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6}
                       value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))} />
              </label>
              {error && <p className="text-[13px] font-medium text-[color:var(--color-booked)]">{error}</p>}
              <button className="btn" type="submit" disabled={loading || code.length !== 6}>
                {loading ? 'Verifying…' : 'Verify'}
              </button>
            </form>
          )}

          {step === 'password' && (
            <form onSubmit={setNewPassword} className="flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="hd">New password</span>
                <input className="field" type="password" required autoComplete="new-password" autoFocus
                       value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="hd">Confirm</span>
                <input className="field" type="password" required autoComplete="new-password"
                       value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </label>
              {error && <p className="text-[13px] font-medium text-[color:var(--color-booked)]">{error}</p>}
              <button className="btn" type="submit" disabled={loading}>
                {loading ? 'Saving…' : 'Set password and sign in'}
              </button>
            </form>
          )}

          <div className="mt-4 border-t border-[color:var(--color-line-soft)] pt-3 text-center">
            <Link href="/admin/login"
                  className="text-[12.5px] text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]">
              Back to sign in
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
