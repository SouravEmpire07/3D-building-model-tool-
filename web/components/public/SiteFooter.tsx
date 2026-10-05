import Link from 'next/link';
import type { PublicProjectLink } from '@/lib/company';

/**
 * The tenant's public footer. Carries the three things a buyer-facing property
 * page is expected to state and this site was missing entirely: who the
 * developer legally is, where they are, and that the numbers on the page are
 * live rather than a fixed quote.
 *
 * Server Component. Rendered by PublicShell, which the two immersive routes
 * (/plan, /map) deliberately do not use.
 */

interface Props {
  legalName: string;
  tagline: string;
  address: string;
  projects: PublicProjectLink[];
}

export default function SiteFooter({ legalName, tagline, address, projects }: Props) {
  return (
    <footer className="mt-20 border-t border-[color:var(--color-line)] bg-[color:var(--color-card)]">
      <div className="mx-auto max-w-5xl px-6 py-11">
        <div className="grid gap-9 sm:grid-cols-[1fr_auto]">
          <div className="max-w-md">
            <p className="text-[15px] font-semibold tracking-tight">{legalName}</p>
            {tagline && (
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-[color:var(--color-muted)]">
                {tagline}
              </p>
            )}
            {address && (
              <p className="mono mt-3 text-[11.5px] text-[color:var(--color-faint)]">{address}</p>
            )}
          </div>

          {projects.length > 0 && (
            <nav aria-label="Projects" className="sm:text-right">
              <p className="hd">Projects</p>
              <ul className="m-0 mt-2.5 list-none space-y-1.5 p-0">
                {projects.map((p) => (
                  <li key={p.slug}>
                    <Link
                      href={`/${p.slug}`}
                      className="text-[13.5px] text-[color:var(--color-muted)] transition hover:text-[color:var(--color-ink)]"
                    >
                      {p.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>

        <p className="mono mt-9 border-t border-[color:var(--color-line-soft)] pt-4 text-[10.5px] leading-relaxed text-[color:var(--color-muted)]">
          © {new Date().getFullYear()} {legalName}. Availability, dimensions and pricing shown here
          are live and may change without notice. They do not constitute an offer or a contract.
        </p>
      </div>
    </footer>
  );
}
