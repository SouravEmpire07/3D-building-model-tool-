import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import localFont from 'next/font/local';
import { requireMember } from '@/lib/admin';
import { tenantUrls } from '@/lib/acting-company';
import PlatformNav from '@/components/admin/platform/PlatformNav';

/**
 * Rethink Sans — the brand's own face, and the whole of "Sans for Hooks + Body".
 *
 * Loaded HERE rather than in the root layout on purpose: next/font emits its
 * @font-face and its preload only for the routes that actually use the loader,
 * so the tenant admin and the public site pay nothing for it and keep IBM Plex
 * exactly as they were. The files are self-hosted out of the app's own origin,
 * which `font-src 'self'` in next.config.ts already allows — no CSP change.
 *
 * The variable font carries wght 400–800, declared as a range so every weight
 * the console asks for (600 for controls, 700 for the wordmark) is a real
 * instance rather than a synthesised bold.
 */
const rethinkSans = localFont({
  src: [
    {
      path: '../../../../assets/fonts/RethinkSans-VariableFont_wght.ttf',
      weight: '400 800',
      style: 'normal',
    },
    {
      path: '../../../../assets/fonts/RethinkSans-Italic-VariableFont_wght.ttf',
      weight: '400 800',
      style: 'italic',
    },
  ],
  variable: '--pl-font-sans',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
});

/**
 * The super admin's own shell — its own route group, so it inherits nothing
 * from the tenant admin.
 *
 * Everything under `(platform)` renders inside `.pl-shell`: ivory ground, coal
 * ink, one emerald accent, tokens scoped to that class in globals.css. No
 * `--color-*` token is redeclared, so nothing here can reach the tenant admin
 * or the public site.
 *
 * The shell is one viewport tall and never scrolls itself: the nav is fixed
 * (rail from md, top bar below it) and the PAGE scrolls inside `<main>`. That
 * is what lets a full-height child — the leads table — size itself with
 * `h-full` and land exactly on the bottom of the viewport.
 */
export const dynamic = 'force-dynamic';

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const { member, company, isStaff, acting } = await requireMember();

  // Second belt on the forced password change. proxy.ts is the gate that
  // matters (it runs before every /admin/* request); this repeats it so the
  // console can never render for someone still holding a handed-over password.
  if (member.must_change_password) redirect('/admin/change-password');

  // This whole group is platform-only. A company member who reaches it — by a
  // stale bookmark, or because staff lost their staff row — goes to their own
  // admin rather than seeing an empty console.
  if (!isStaff) redirect('/admin/projects');

  const host = (await headers()).get('host');
  const actingScope =
    acting && company
      ? { name: company.name, host: tenantUrls(company.slug, host).tenantHost }
      : null;

  /**
   * The rail's open/shut preference, resolved HERE rather than in the browser.
   * This layout is already force-dynamic, so the read is free, and the first
   * HTML the browser paints is already the right width — which is the only way
   * to have no flash. localStorage cannot manage that: it is unreadable until
   * hydration, which is exactly the frame the rail would be wrong in.
   * It is a UI preference and nothing else, so it is not httpOnly and the
   * toggle writes it from the client.
   */
  const railCollapsed = (await cookies()).get('bsft_rail')?.value === 'shut';

  return (
    <div className={`pl-shell ${rethinkSans.variable} flex h-dvh flex-col overflow-hidden md:flex-row`}>
      {/*
        Newsreader, headlines only. React hoists this into <head>, so the serif
        is requested on the four platform routes and nowhere else — the root
        layout's IBM Plex sheet is untouched and every tenant surface still
        downloads exactly what it downloaded before. fonts.googleapis.com is
        already in the CSP style-src and fonts.gstatic.com in font-src.
      */}
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400..600&display=swap"
      />

      <a
        href="#platform-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-[color:var(--pl-act)] focus:px-3 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-[color:var(--pl-ground)]"
      >
        Skip to content
      </a>

      <PlatformNav email={member.email} acting={actingScope} initialCollapsed={railCollapsed} />

      <main id="platform-main" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}
