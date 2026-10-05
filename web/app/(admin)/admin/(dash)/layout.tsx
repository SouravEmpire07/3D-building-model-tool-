import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import localFont from 'next/font/local';
import AdminNav, { type NavItem } from '@/components/admin/AdminNav';
import ActingCompanyBar, { UnscopedStaffBar } from '@/components/admin/ActingCompanyBar';
import {
  BillingNotice, SubscriptionLock, isPaused, type Billing,
} from '@/components/admin/SubscriptionState';
import { requireMember } from '@/lib/admin';
import { createServerClient } from '@/lib/supabase/server';
import { tenantUrls } from '@/lib/acting-company';
import { platformAdminUrl } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

/**
 * Rethink Sans — the brand's own face, and the whole of "Sans for Hooks + Body".
 *
 * Loaded HERE rather than in the root layout on purpose: next/font emits its
 * @font-face and its preload only for the routes that actually use the loader,
 * so the public site keeps IBM Plex exactly as it was and pays nothing for
 * this. The files are self-hosted out of the app's own origin, which
 * `font-src 'self'` in next.config.ts already allows — no CSP change.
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
  variable: '--ca-font-sans',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
});

/**
 * The company admin's navigation — all of it, for everyone who reaches this
 * shell. There is deliberately no platform item, not even for staff: the super
 * admin is a separate surface with its own shell, and the moment staff are
 * inside a company the session IS that company's admin. proxy.ts enforces the
 * same thing on the request, so the nav is not the gate — it just stops lying
 * about what this session can do.
 */
const NAV: NavItem[] = [
  { href: '/admin/projects', label: 'Projects' },
  { href: '/admin/landmarks', label: 'Landmarks' },
  { href: '/admin/enquiries', label: 'Enquiries' },
  { href: '/admin/team', label: 'Team' },
  { href: '/admin/company', label: 'Company' },
];

/** The rail's open/shut preference. Distinct from the console's `bsft_rail`. */
const RAIL_COOKIE = 'bsft_ca_rail';

/**
 * The shell is one viewport tall and never scrolls itself: the support bar and
 * the billing notice (if any) are the top rows, then the nav is fixed in place
 * (rail from md, top bar below it) and the PAGE scrolls inside `<main>`.
 *
 * That is what lets a full-height child work. Those bars sit OUTSIDE the scroll
 * area and span the full width, above the nav — so they are on screen at every
 * width, on every page, and the scrolling box is exactly "the viewport minus
 * the bars minus the nav". A child asking for `h-full` (MappingShell,
 * InventoryTable) gets precisely the space that is left, with no hard-coded
 * offsets to drift.
 *
 * `.ca-shell` carries the brand: ivory ground, coal ink, one emerald accent,
 * tokens scoped to that class in globals.css. It shares no class name with the
 * console's `.pl-shell`, so neither surface can reach the other, and nothing
 * here is visible to the public tree.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Sign-in and the change-password screen live OUTSIDE this route group, so
  // they never inherit the shell and never require a member.
  const { member, company, isStaff, acting } = await requireMember();

  // Second belt on the forced password change. proxy.ts is the gate that
  // matters (it runs before every /admin/* request); this repeats it so the
  // shell can never render for a member who still holds a handed-over
  // password, whatever the proxy matcher is edited to skip later.
  if (member.must_change_password) redirect('/admin/change-password');

  const host = (await headers()).get('host');
  const platformUrl = platformAdminUrl(host);

  // Which client this is, in the form the operator recognises.
  const actingHost = acting && company ? tenantUrls(company.slug, host).tenantHost : null;

  // Staff without a company session are the only other case that needs a word;
  // a company's own members see none of this, ever. requireMember() now scopes
  // staff by the HOST too, so a tenant admin host is already `acting` — this is
  // the genuinely unscoped case: staff on the platform host who typed a company
  // URL, where the pages really are showing every company.
  const showUnscoped = isStaff && !acting;

  /**
   * The rail's open/shut preference, resolved HERE rather than in the browser.
   * This layout is already force-dynamic, so the read is free, and the first
   * HTML the browser paints is already the right width — the only way to have
   * no flash. localStorage cannot manage that: it is unreadable until
   * hydration, which is exactly the frame the rail would be wrong in. It is a
   * UI preference and nothing else, so it is not httpOnly and the toggle in
   * AdminNav writes it from the client.
   */
  const railCollapsed = (await cookies()).get(RAIL_COOKIE)?.value === 'shut';

  /**
   * The commercial state of the company whose tool this is. Own-company read is
   * allowed by RLS (`subs_read`) and staff read every company, so this is one
   * cheap query and no service role. Any failure leaves `billing` null, which
   * every consumer treats as active — the same fail-open the SQL gate takes,
   * for the same reason: darkening a paying tenant's own admin during a blip is
   * worse than showing a lapsed one a working dashboard for a few minutes.
   */
  let billing: Billing | null = null;
  if (company) {
    const db = await createServerClient();
    const { data } = await db
      .from('company_subscriptions')
      .select('status,expires_at,suspended_at,deleted_at')
      .eq('company_id', company.id)
      .maybeSingle();
    billing = (data as Billing | null) ?? null;
  }
  // Staff are never locked: they are the ones who un-suspend it.
  const locked = isPaused(billing) && !isStaff;

  return (
    <div className={`ca-shell ${rethinkSans.variable} flex h-dvh flex-col overflow-hidden`}>
      {/*
        Newsreader, headlines only. React hoists this into <head>, so the serif
        is requested on the admin routes and nowhere else — the root layout's
        IBM Plex sheet is untouched and every public surface still downloads
        exactly what it downloaded before. fonts.googleapis.com is already in
        the CSP style-src and fonts.gstatic.com in font-src.
      */}
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400..600&display=swap"
      />

      <a
        href="#admin-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[80] focus:rounded-md focus:bg-[color:var(--ca-ink)] focus:px-3 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-[color:var(--ca-ground)]"
      >
        Skip to content
      </a>

      {acting && company && actingHost ? (
        <ActingCompanyBar
          name={company.name}
          host={actingHost}
          email={member.email}
          platformUrl={platformUrl}
        />
      ) : showUnscoped ? (
        <UnscopedStaffBar platformUrl={platformUrl} />
      ) : null}

      <BillingNotice billing={billing} isStaff={isStaff} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex-row">
        <AdminNav
          items={NAV}
          scopeName={company?.name ?? 'BookSFT'}
          // A heading the reader already understands takes no subtitle: a
          // company member sees their own name and nothing under it. The note
          // exists only where the name alone is not the whole story.
          scopeNote={acting ? actingHost : showUnscoped ? 'Every company' : null}
          email={member.email}
          roleLabel={isStaff ? 'Platform staff' : member.is_owner ? 'Owner' : 'Member'}
          acting={acting}
          initialCollapsed={railCollapsed}
        />

        <main id="admin-main" className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            {locked && billing ? <SubscriptionLock billing={billing} /> : children}
          </div>
        </main>
      </div>
    </div>
  );
}
