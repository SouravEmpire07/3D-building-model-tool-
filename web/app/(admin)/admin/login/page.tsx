'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import localFont from 'next/font/local';

/**
 * Sign-in sits OUTSIDE the admin shell, so it loads the brand faces itself.
 * Without this a client signs in on the old palette and lands on ivory — the
 * one visible seam left in the admin.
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
 * Sign in: email + password, one step. There is no second factor.
 *
 * That is a deliberate, owner-approved simplification. The app sends NO email
 * — there is no SMTP configured and none is planned — so an emailed code could
 * not be delivered and a "forgot password" link could only fail silently.
 * Accounts are provisioned by the super admin, who sets the password and hands
 * it over out of band; `members.must_change_password` then forces the holder to
 * replace it before they can reach a single admin page (see proxy.ts).
 *
 * Because the password is now the ONLY thing between a stranger and a whole
 * company's inventory, do not weaken this file further: no "remember me" that
 * outlives the session cookie, no email enumeration in the error text (one
 * message for both a wrong address and a wrong password), and no client-side
 * decision about who is an admin — proxy.ts checks membership on every request.
 */
export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createBrowserClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) {
      setError('Invalid email or password.');
      setLoading(false);
      return;
    }

    // /admin, not a fixed page: proxy.ts sends a member with a password to
    // change to the change screen, platform staff to the platform overview and
    // a company member to their projects.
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
      <div className="w-full max-w-[380px]">
        <div className="mb-7">
          <p className="mono text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--color-accent)]">
            BookSFT
          </p>
          <h1 className="ca-title mt-2">Sign in</h1>
          <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">
            Admin access for your company’s inventory.
          </p>
        </div>

        <div className="panel p-5">
          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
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
            {error && (
              <p className="text-[13px] font-medium text-[color:var(--ca-alert)]">{error}</p>
            )}
            <button className="btn mt-1" type="submit" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>

        {/* No self-service reset exists, so say what to do instead of linking to
            a page that would email a code nothing can deliver. */}
        <p className="mt-4 text-center text-[12.5px] leading-relaxed text-[color:var(--color-muted)]">
          Forgotten your password? Ask your BookSFT administrator to reset it —
          they will give you a temporary one to change at sign-in.
        </p>
      </div>
    </main>
  );
}
