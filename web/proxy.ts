import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';
import type { Database } from '@/types/db';
import { companySlugFromHost, isMarketingHost, adminScopeFromHost, type AdminScope } from '@/lib/tenant';

// ─────────────────────────────────────────────────────────────────────────
// Host-based routing (multi-tenant). Ported deliberately from v1 rather than
// rewritten: this is the file that decides who reaches the admin.
//
// * admin.booksft.*        → platform (super) admin
// * {slug}.admin.*         → that company's admin
// * {slug}.xploresft.com   → that company's public site
// * booksft.*              → the product marketing site
// * localhost              → default company, and /admin at platform scope
//
// Public paths are rewritten into the internal /[company]/... tree, so the
// company slug never appears in a visible URL.
// ─────────────────────────────────────────────────────────────────────────

function hostnameOf(request: NextRequest): string {
  return (request.headers.get('host') ?? '').split(':')[0].toLowerCase();
}

/**
 * The support-access cookie, read here rather than imported from
 * lib/acting-company.ts: that module reads next/headers and so is server-only,
 * while everything the proxy imports has to stay pure (see lib/tenant.ts). The
 * name and the shape are duplicated deliberately — keep the two in step.
 */
const ACTING_COOKIE = 'bsft_acting_company';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isPlatformPath = (pathname: string) =>
  pathname === '/admin/platform' || pathname.startsWith('/admin/platform/');

/**
 * Auth + authorization gate for /admin/*.
 *
 * SECURITY: authenticated is NOT authorised. Supabase can mint an
 * `authenticated` session for anyone who signs up, so membership in
 * public.members (is_active) is checked explicitly here. RLS enforces the same
 * thing at the data layer; this is the matching app-layer gate.
 *
 * A member with company_id NULL is platform staff.
 *
 * It is also where the forced password change is enforced. That gate lives
 * here rather than in a layout because this function runs before EVERY
 * /admin/* request — page, layout or route handler, cached or not — so a
 * member holding a password somebody else has read cannot reach an admin page
 * by typing its URL, following a stale link or having one prefetched.
 */
async function guardAdmin(request: NextRequest, scope: AdminScope): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(list) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data: { user } } = await supabase.auth.getUser();

  // /admin/login is the only page reachable without a session. There is no
  // /admin/forgot-password: the app sends no email, so a self-service reset
  // could only fail silently. A locked-out member asks a super admin, who
  // resets it through /api/admin/companies/[id]/owner-password.
  const isLoginPage = pathname === '/admin/login';
  const isChangePage = pathname === '/admin/change-password';

  if (!user) {
    if (isLoginPage) return response;
    return NextResponse.redirect(new URL('/admin/login', request.url));
  }

  const { data: member } = await supabase
    .from('members')
    .select('id, company_id, must_change_password')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (!member) {
    // Signed in but not a member: only the login page. RLS already denies data.
    if (isLoginPage) return response;
    return NextResponse.redirect(new URL('/admin/login', request.url));
  }

  // ── Forced password change ─────────────────────────────────────────────
  // A member whose password was set by somebody else (provisioning, or a
  // super-admin reset) may reach exactly one page until they replace it.
  // Checked before the host match and before every other redirect below, so
  // there is no ordering in which an admin page renders first.
  if (member.must_change_password) {
    if (isChangePage) return response;
    return NextResponse.redirect(new URL('/admin/change-password', request.url));
  }

  // Not forced: the same page still serves a member who chooses to change
  // their password, so let it through. It is only the forced case that has to
  // be inescapable, and it already is.
  if (isChangePage) return response;

  // ── Host ↔ member match ────────────────────────────────────────────────
  // Platform staff (company_id null) may browse any admin host. A company
  // member on the wrong host is redirected to their own, not shown an error —
  // the usual cause is a bookmarked URL.
  if (!isLoginPage && member.company_id !== null) {
    const { data: own } = await supabase
      .from('companies')
      .select('slug')
      .eq('id', member.company_id)
      .maybeSingle();
    const ownSlug = own?.slug;
    const onWrongHost =
      scope.type === 'platform' || (scope.type === 'tenant' && scope.slug !== ownSlug);

    if (onWrongHost && ownSlug) {
      const url = request.nextUrl.clone();
      const rawHost = request.headers.get('host') ?? '';
      const [, port] = rawHost.split(':');
      const isLocalHost = rawHost.includes('localhost');
      url.host = isLocalHost
        ? `${ownSlug}.admin.localhost${port ? `:${port}` : ''}`
        : `${ownSlug}.admin.${process.env.NEXT_PUBLIC_TENANT_ROOT_DOMAIN ?? 'xploresft.com'}`;
      url.pathname = '/admin/projects';
      return NextResponse.redirect(url);
    }
    if (onWrongHost) return NextResponse.redirect(new URL('/admin/login', request.url));
  }

  // ── The two buildings ──────────────────────────────────────────────────
  // /admin/platform/** is the super admin's own surface and is served only to
  // platform staff, on a platform host, NOT inside a company. The last clause
  // is the one that matters: while the acting cookie is set the session IS that
  // company's admin, and a platform page must not render even half-authorised —
  // so the request is turned around at the door and lands back in the company
  // admin, exactly where the operator already was.
  //
  // Enforced here rather than only in the nav because the nav is not a gate: a
  // typed URL, a bookmark or a prefetched link all reach this function first.
  // The way out needs no exception — it is a POST to /api/admin/act-as, and
  // /api/* is outside this matcher — so blocking every platform PAGE is free.
  const isStaff = member.company_id === null;
  const actingCookie = request.cookies.get(ACTING_COOKIE)?.value ?? '';
  const acting = isStaff && UUID_RE.test(actingCookie);

  if (isPlatformPath(pathname) && !(isStaff && scope.type === 'platform' && !acting)) {
    return NextResponse.redirect(new URL('/admin/projects', request.url));
  }

  // Already signed in: /admin/login and the bare /admin both resolve to the
  // landing page for this session — which for staff inside a company is the
  // company admin, not the platform, or the redirect above would bounce them
  // straight back out again. Both are decided AFTER the forced-change gate, so
  // neither is a way around it.
  if (isLoginPage || pathname === '/admin') {
    const home =
      scope.type === 'platform' && isStaff && !acting ? '/admin/platform' : '/admin/projects';
    return NextResponse.redirect(new URL(home, request.url));
  }

  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = hostnameOf(request);
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  const adminScope = adminScopeFromHost(host);
  const isAdminHost = adminScope !== null && !isLocal;
  const isAdminPath = pathname === '/admin' || pathname.startsWith('/admin/');

  // ── Admin routing ──────────────────────────────────────────────────────
  if (isAdminHost && adminScope) {
    if (pathname === '/') return NextResponse.redirect(new URL('/admin', request.url));
    if (isAdminPath) return guardAdmin(request, adminScope);
  } else if (isAdminPath) {
    // Local dev keeps /admin on bare localhost, at platform scope.
    if (isLocal && adminScope) return guardAdmin(request, adminScope);
    // On a public tenant host the admin simply does not exist.
    const url = request.nextUrl.clone();
    url.pathname = '/admin-not-available';
    return NextResponse.rewrite(url);
  }

  // ── Marketing site ─────────────────────────────────────────────────────
  if (isMarketingHost(host)) {
    const url = request.nextUrl.clone();
    url.pathname = `/booksft${pathname === '/' ? '' : pathname}`;
    return NextResponse.rewrite(url);
  }

  // ── Legacy /project/{slug} → /{slug} ───────────────────────────────────
  if (pathname === '/project' || pathname.startsWith('/project/')) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice('/project'.length) || '/';
    return NextResponse.redirect(url, 301);
  }

  // ── Tenant rewrite ─────────────────────────────────────────────────────
  const companySlug = companySlugFromHost(host);
  const url = request.nextUrl.clone();
  url.pathname = `/${companySlug}${pathname === '/' ? '' : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ['/((?!api|_next|.*\\..*).*)'],
};
