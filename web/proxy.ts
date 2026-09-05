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
 * Auth + authorization gate for /admin/*.
 *
 * SECURITY: authenticated is NOT authorised. Supabase can mint an
 * `authenticated` session for anyone who signs up, so membership in
 * public.members (is_active) is checked explicitly here. RLS enforces the same
 * thing at the data layer; this is the matching app-layer gate.
 *
 * A member with company_id NULL is platform staff.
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

  const isLoginPage = pathname === '/admin/login';
  const isForgotPage = pathname === '/admin/forgot-password';
  const isPublicAuthPage = isLoginPage || isForgotPage;

  if (pathname === '/admin') {
    return NextResponse.redirect(
      new URL(scope.type === 'platform' ? '/admin/platform' : '/admin/projects', request.url),
    );
  }

  if (!user) {
    if (isPublicAuthPage) return response;
    return NextResponse.redirect(new URL('/admin/login', request.url));
  }

  const { data: member } = await supabase
    .from('members')
    .select('id, company_id')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (!member) {
    // Signed in but not a member: only the auth pages. RLS already denies data.
    if (isPublicAuthPage) return response;
    return NextResponse.redirect(new URL('/admin/login', request.url));
  }

  // ── Host ↔ member match ────────────────────────────────────────────────
  // Platform staff (company_id null) may browse any admin host. A company
  // member on the wrong host is redirected to their own, not shown an error —
  // the usual cause is a bookmarked URL.
  if (!isPublicAuthPage && member.company_id !== null) {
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

  if (isLoginPage) {
    return NextResponse.redirect(
      new URL(scope.type === 'platform' ? '/admin/platform' : '/admin/projects', request.url),
    );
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
