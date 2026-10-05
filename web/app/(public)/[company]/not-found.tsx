import Link from 'next/link';

/**
 * Tenant 404. Renders INSIDE the [company] layout, so it keeps the developer's
 * header and footer and a buyer always has a way back — the bare Next.js 404
 * ("This page could not be found.") gave them neither.
 *
 * Deliberately says nothing about which of company / project / unit was
 * missing: an unknown subdomain resolves to no company at all and lands here
 * too, and enumerating what exists is not useful to a visitor.
 */
export default function TenantNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col items-start px-6 py-24">
      <p className="mono text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--color-accent)]">
        404
      </p>
      <h1 className="mt-3 text-3xl font-bold leading-tight tracking-tight">
        This page isn&rsquo;t here
      </h1>
      <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[color:var(--color-muted)]">
        The link may be out of date, or the project or unit it pointed to is no longer listed.
        Everything currently open for enquiry is on the home page.
      </p>
      <Link href="/" className="btn mt-6">
        Go to the home page
      </Link>
    </main>
  );
}
