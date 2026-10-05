import Link from 'next/link';
import { MARKETING_ORIGIN } from '@/lib/seo/site';

/**
 * The ROOT 404 — reached when the subdomain itself resolves to nothing.
 *
 * `app/(public)/[company]/not-found.tsx` handles a bad path inside a real
 * tenant. But when the company slug is unknown the `[company]` layout calls
 * notFound() before that boundary exists, so this file is what a visitor sees.
 * Without it Next serves its unstyled default, which on a customer's own
 * subdomain reads as a broken product rather than a wrong address.
 *
 * It deliberately names no tenant: at this point we do not know which one was
 * meant, and guessing would be worse than saying so.
 */
export default function RootNotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 py-16">
      <div className="w-full max-w-[420px] text-center">
        <p className="mono text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--color-accent)]">
          BookSFT
        </p>
        <h1 className="mt-3 text-[28px] font-bold leading-tight tracking-tight">
          There&rsquo;s nothing at this address
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[color:var(--color-muted)]">
          This web address doesn&rsquo;t belong to a live site. Check the spelling, or ask
          whoever shared the link for the right one.
        </p>
        <a href={MARKETING_ORIGIN} className="btn mt-7 inline-flex">
          What is BookSFT?
        </a>
        <p className="mt-4 text-[12.5px] text-[color:var(--color-faint)]">
          If this is your site,{' '}
          <Link href="/admin/login" className="underline hover:text-[color:var(--color-ink)]">
            sign in
          </Link>{' '}
          to check it&rsquo;s published.
        </p>
      </div>
    </main>
  );
}
