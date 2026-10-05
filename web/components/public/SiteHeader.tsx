import Link from 'next/link';
import type { PublicProjectLink } from '@/lib/company';

/**
 * The tenant's public header. Restrained on purpose: the developer's name is
 * the only brand on the page, and it is the way back to the company landing —
 * most buyers arrive on a deep link to one unit, not on the front door.
 *
 * Server Component. Rendered by PublicShell, which the two immersive routes
 * (/plan, /map) deliberately do not use.
 */

interface Props {
  name: string;
  logoUrl: string | null;
  locality: string;
  projects: PublicProjectLink[];
}

const MAX_INLINE_PROJECTS = 4;

export default function SiteHeader({ name, logoUrl, locality, projects }: Props) {
  const inline = projects.slice(0, MAX_INLINE_PROJECTS);
  const overflowing = projects.length > MAX_INLINE_PROJECTS;

  return (
    <header className="sticky top-0 z-40 border-b border-[color:var(--color-line)] bg-[color:var(--color-paper)]/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-5 px-6 py-3">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          {/* Deliberately a bare <img>, not next/image: a 28px mark gains
              nothing from the optimiser, and companies.logo_url is
              admin-supplied and not guaranteed to match images.remotePatterns —
              next/image would throw at request time on an off-pattern host. */}
          {logoUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={logoUrl}
              alt=""
              width={28}
              height={28}
              className="h-7 w-7 shrink-0 rounded object-contain"
            />
          )}
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold leading-tight tracking-tight">
              {name}
            </span>
            {locality && (
              <span className="mono hidden truncate text-[9.5px] font-medium uppercase tracking-[0.13em] text-[color:var(--color-muted)] sm:block">
                {locality}
              </span>
            )}
          </span>
        </Link>

        {projects.length > 1 && (
          <nav aria-label="Projects" className="flex min-w-0 items-center gap-4 overflow-x-auto">
            {inline.map((p) => (
              <Link
                key={p.slug}
                href={`/${p.slug}`}
                className="shrink-0 whitespace-nowrap text-[13px] text-[color:var(--color-muted)] transition hover:text-[color:var(--color-ink)]"
              >
                {p.name}
              </Link>
            ))}
            {overflowing && (
              <Link
                href="/"
                className="shrink-0 whitespace-nowrap text-[13px] font-medium text-[color:var(--color-accent)]"
              >
                All {projects.length}
              </Link>
            )}
          </nav>
        )}
      </div>
    </header>
  );
}
