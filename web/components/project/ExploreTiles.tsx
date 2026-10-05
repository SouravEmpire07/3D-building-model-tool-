import Link from 'next/link';

/**
 * The three ways to explore a project from its landing page. Plain Links —
 * no client state — so this stays a Server Component like the page that
 * renders it.
 */

export interface ExploreTile {
  href: string;
  label: string;
  description: string;
}

interface Props {
  tiles: ExploreTile[];
}

export default function ExploreTiles({ tiles }: Props) {
  if (!tiles.length) return null;

  return (
    <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-3">
      {tiles.map((t) => (
        <li key={t.href}>
          <Link
            href={t.href}
            className="panel group flex h-full flex-col justify-between gap-3 p-5 transition hover:shadow-lg"
          >
            <div>
              <h3 className="text-[17px] font-semibold tracking-tight">{t.label}</h3>
              <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">{t.description}</p>
            </div>
            <span className="mono inline-flex items-center gap-1.5 text-[12px] font-semibold text-[color:var(--color-accent)]">
              Open
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
                   strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                   className="transition group-hover:translate-x-0.5">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
