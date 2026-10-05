import Link from 'next/link';

/**
 * Breadcrumb + the four ways through one project, rendered at the top of every
 * non-immersive project page. Before this, a buyer who landed on a unit page
 * had exactly one link — "← project name" — and no route at all to the plan,
 * the map or the documents.
 *
 * Server Component: the current tab is passed in, not read from a hook, so this
 * costs no client bundle.
 */

export type ProjectTab = 'overview' | 'plan' | 'map' | 'documents' | 'unit';

interface Props {
  projectSlug: string;
  projectName: string;
  mapEnabled: boolean;
  current: ProjectTab;
  /** Trailing crumb — the unit identifier on a unit page. */
  trail?: string;
}

export default function ProjectNav({
  projectSlug, projectName, mapEnabled, current, trail,
}: Props) {
  const tabs: { key: ProjectTab; href: string; label: string }[] = [
    { key: 'overview', href: `/${projectSlug}`, label: 'Overview' },
    { key: 'plan', href: `/${projectSlug}/plan`, label: 'Site view' },
    ...(mapEnabled ? [{ key: 'map' as ProjectTab, href: `/${projectSlug}/map`, label: 'Map view' }] : []),
    { key: 'documents', href: `/${projectSlug}/documents`, label: 'Documents' },
  ];

  return (
    <nav aria-label="Project" className="mb-7 border-b border-[color:var(--color-line)] pb-3">
      <p className="flex min-w-0 flex-wrap items-baseline gap-1.5 text-[13px]">
        {current === 'overview' ? (
          <span className="font-medium">{projectName}</span>
        ) : (
          <Link
            href={`/${projectSlug}`}
            className="font-medium text-[color:var(--color-muted)] transition hover:text-[color:var(--color-ink)]"
          >
            {projectName}
          </Link>
        )}
        {trail && (
          <>
            <span aria-hidden="true" className="text-[color:var(--color-faint)]">/</span>
            <span className="mono font-medium">{trail}</span>
          </>
        )}
      </p>

      <ul className="m-0 mt-2.5 flex list-none flex-wrap items-center gap-x-5 gap-y-1.5 p-0">
        {tabs.map((t) => {
          const active = t.key === current;
          return (
            <li key={t.key}>
              <Link
                href={t.href}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'text-[13px] font-semibold text-[color:var(--color-ink)] underline decoration-[color:var(--color-accent)] decoration-2 underline-offset-[6px]'
                    : 'text-[13px] text-[color:var(--color-muted)] transition hover:text-[color:var(--color-ink)]'
                }
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
