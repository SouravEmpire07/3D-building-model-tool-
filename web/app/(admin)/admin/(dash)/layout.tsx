import Link from 'next/link';
import SignOutButton from '@/components/admin/SignOutButton';
import { requireMember } from '@/lib/admin';

export const dynamic = 'force-dynamic';

const NAV = [
  { href: '/admin/projects', label: 'Projects' },
  { href: '/admin/enquiries', label: 'Enquiries' },
  { href: '/admin/team', label: 'Team' },
  { href: '/admin/company', label: 'Company' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Sign-in and password recovery live OUTSIDE this route group, so they
  // never inherit the shell and never require a member.
  const { member, company, isStaff } = await requireMember();

  return (
    <div className="flex min-h-dvh">
      <aside className="flex w-[212px] shrink-0 flex-col border-r border-[color:var(--color-line)] bg-white">
        <div className="border-b border-[color:var(--color-line)] px-4 py-4">
          <p className="mono text-[10px] font-semibold uppercase tracking-[0.13em] text-[color:var(--color-accent)]">
            {isStaff ? 'Platform' : 'Company'}
          </p>
          <p className="mt-1 truncate text-[15px] font-semibold tracking-tight">
            {company?.name ?? 'BookSFT'}
          </p>
        </div>

        <nav className="flex flex-1 flex-col gap-0.5 p-2.5">
          {isStaff && (
            <Link href="/admin/platform"
                  className="rounded-md px-3 py-2 text-[13.5px] font-medium text-[color:var(--color-muted)] hover:bg-[color:var(--color-paper-2)] hover:text-[color:var(--color-ink)]">
              Overview
            </Link>
          )}
          {NAV.map((item) => (
            <Link key={item.href} href={item.href}
                  className="rounded-md px-3 py-2 text-[13.5px] font-medium text-[color:var(--color-muted)] hover:bg-[color:var(--color-paper-2)] hover:text-[color:var(--color-ink)]">
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="border-t border-[color:var(--color-line)] p-3">
          <p className="truncate text-[12px] text-[color:var(--color-muted)]">{member.email}</p>
          <p className="mt-0.5 text-[11px] text-[color:var(--color-faint)]">
            {isStaff ? 'Platform staff' : member.is_owner ? 'Owner' : 'Member'}
          </p>
          <SignOutButton />
        </div>
      </aside>

      <main className="min-w-0 flex-1 bg-[color:var(--color-paper)]">{children}</main>
    </div>
  );
}
