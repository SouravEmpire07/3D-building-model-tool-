'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import { createBrowserClient } from '@/lib/supabase/client';
import type { Database } from '@/types/db';

type Step = 'credentials' | 'otp';

/**
 * Two-step sign-in, ported from v1 because the ordering is the security.
 *
 * Step 1 validates the password on an EPHEMERAL client that never writes a
 * cookie, so no session exists yet. Step 2 is the only thing that mints the
 * real session. Calling signInWithPassword on the cookie client in step 1
 * would make the second factor cosmetic.
 *
 * members.otp_bypass = true turns the code screen into a placeholder for that
 * one account. It is an intentional, owner-requested convenience and is safe
 * only because the password is still required.
 */
export default function AdminLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [bypassOtp, setBypassOtp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    // Non-persisting client: checks the password without ever writing auth
    // cookies. Any session it mints lives only in memory.
    const ephemeral = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    const { data: signIn, error: pwError } = await ephemeral.auth.signInWithPassword({
      email, password,
    });
    if (pwError || !signIn.user) {
      setError('Invalid email or password.');
      setLoading(false);
      return;
    }

    const { data: row } = await ephemeral
      .from('members')
      .select('otp_bypass')
      .eq('id', signIn.user.id)
      .eq('is_active', true)
      .maybeSingle();

    const canBypass = row?.otp_bypass === true;
    setBypassOtp(canBypass);
    await ephemeral.auth.signOut();

    if (canBypass) {
      setLoading(false);
      setStep('otp');
      return;
    }

    // shouldCreateUser:false keeps public signups closed — only existing
    // members ever receive a code.
    const supabase = createBrowserClient();
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    if (otpError) {
      setError(otpError.message);
      setLoading(false);
      return;
    }
    setLoading(false);
    setStep('otp');
  }

  async function handleOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!bypassOtp && code.length !== 6) return;
    setError(null);
    setLoading(true);

    const supabase = createBrowserClient();

    if (bypassOtp) {
      const { error: pwError } = await supabase.auth.signInWithPassword({ email, password });
      if (pwError) {
        setError('Invalid email or password.');
        setLoading(false);
        return;
      }
    } else {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email, token: code, type: 'email',
      });
      if (verifyError) {
        setError('Incorrect or expired code. Please try again.');
        setCode('');
        setLoading(false);
        return;
      }
    }

    router.push('/admin/projects');
    router.refresh();
  }

  async function handleResend() {
    setError(null);
    setLoading(true);
    const supabase = createBrowserClient();
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email, options: { shouldCreateUser: false },
    });
    setLoading(false);
    if (otpError) setError(otpError.message);
  }

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-12">
      <div className="w-full max-w-[380px]">
        <div className="mb-7">
          <p className="mono text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--color-accent)]">
            BookSFT
          </p>
          <h1 className="mt-2 text-[26px] font-bold leading-tight tracking-tight">
            {step === 'credentials' ? 'Sign in' : 'Check your email'}
          </h1>
          <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">
            {step === 'credentials'
              ? 'Admin access for your company’s inventory.'
              : bypassOtp
                ? 'Enter any code to continue.'
                : `We sent a 6-digit code to ${email}.`}
          </p>
        </div>

        <div className="panel p-5">
          {step === 'credentials' ? (
            <form onSubmit={handleCredentials} className="flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="hd">Email</span>
                <input
                  className="field" type="email" required autoComplete="email"
                  value={email} onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="hd">Password</span>
                <input
                  className="field" type="password" required autoComplete="current-password"
                  value={password} onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {error && <p className="text-[13px] font-medium text-[color:var(--color-booked)]">{error}</p>}
              <button className="btn mt-1" type="submit" disabled={loading}>
                {loading ? 'Checking…' : 'Continue'}
              </button>
              <Link
                href="/admin/forgot-password"
                className="text-center text-[12.5px] text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]"
              >
                Forgot password?
              </Link>
            </form>
          ) : (
            <form onSubmit={handleOtp} className="flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="hd">Verification code</span>
                <input
                  className="field mono text-center text-[20px] tracking-[0.4em]"
                  inputMode="numeric" autoComplete="one-time-code" autoFocus
                  maxLength={bypassOtp ? 12 : 6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))}
                />
              </label>
              {error && <p className="text-[13px] font-medium text-[color:var(--color-booked)]">{error}</p>}
              <button className="btn" type="submit" disabled={loading || (!bypassOtp && code.length !== 6)}>
                {loading ? 'Verifying…' : 'Sign in'}
              </button>
              <div className="flex items-center justify-between text-[12.5px]">
                <button
                  type="button"
                  onClick={() => { setStep('credentials'); setCode(''); setError(null); }}
                  className="text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]"
                >
                  ← Back
                </button>
                {!bypassOtp && (
                  <button
                    type="button" onClick={handleResend} disabled={loading}
                    className="text-[color:var(--color-accent)] hover:underline disabled:opacity-50"
                  >
                    Resend code
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
