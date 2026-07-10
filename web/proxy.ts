import { createServerClient } from '@supabase/ssr'
import { type NextRequest, NextResponse } from 'next/server'
import type { Database } from '@/types/database'
import { companySlugFromHost } from '@/lib/tenant'

// ─────────────────────────────────────────────────────────────────────────
// Host-based routing (multi-tenant).
//
// * admin.<anything> (production: admin.booksft.xploresft.com) serves ONLY
//   the admin dashboard. On every other host the /admin/* paths 404.
// * Every other host maps to exactly ONE company (tenant):
//     {slug}.xploresft.com  → that company
//     {slug}.localhost      → that company (dev)
//     booksft.xploresft.com, localhost, *.vercel.app → the default company
//   All public paths are then rewritten into the internal /[company]/...
//   route tree: nava.xploresft.com/manchanbale/plan → /nava/manchanbale/plan.
//   The company slug NEVER appears in the visible URL — links in the app are
//   host-relative and unprefixed.
// * Legacy /project/{slug}... URLs 301 to the new prefix-less /{slug}... form.
// ─────────────────────────────────────────────────────────────────────────

function hostnameOf(request: NextRequest): string {
  return (request.headers.get('host') ?? '').split(':')[0].toLowerCase()
}

// Auth + authorization gate for the /admin/* route tree.
//
// SECURITY: being authenticated is NOT enough — the user must be an active row in
// public.admins. (Supabase Auth can mint `authenticated` sessions for non-admins;
// RLS now also enforces is_admin(), this is the matching app-layer gate.) The
// second factor is an email OTP enforced at sign-in (/admin/login): the browser
// session is only minted after the OTP is verified, so no AAL2 check is needed here.
// Which COMPANY an admin manages is decided by admins.company_id via RLS, not here.
async function guardAdmin(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const isLoginPage = pathname === '/admin/login'
  const isForgotPasswordPage = pathname === '/admin/forgot-password'
  // Pages reachable without an admin session (sign in / recover password).
  const isPublicAuthPage = isLoginPage || isForgotPasswordPage

  if (pathname === '/admin') {
    return NextResponse.redirect(new URL('/admin/projects', request.url))
  }

  // Not signed in → only the public auth pages are reachable.
  if (!user) {
    if (isPublicAuthPage) return supabaseResponse
    return NextResponse.redirect(new URL('/admin/login', request.url))
  }

  // Signed in → must be an active admin.
  const { data: admin } = await supabase
    .from('admins')
    .select('id')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle()

  if (!admin) {
    // Authenticated but not an admin: allow only the public auth pages (to sign in
    // as an admin / recover); block the rest. RLS already denies data access.
    if (isPublicAuthPage) return supabaseResponse
    return NextResponse.redirect(new URL('/admin/login', request.url))
  }

  // Admin and signed in → don't leave them sitting on the login page.
  if (isLoginPage) {
    return NextResponse.redirect(new URL('/admin/projects', request.url))
  }

  return supabaseResponse
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const host = hostnameOf(request)
  const isLocal = host === 'localhost' || host === '127.0.0.1'
  const isAdminHost = host.startsWith('admin.')
  const isAdminPath = pathname === '/admin' || pathname.startsWith('/admin/')

  // ── Admin routing ────────────────────────────────────────────────────────
  if (isAdminHost) {
    // Dedicated admin host: bare root enters the admin app; everything /admin*
    // is gated. Anything else falls through to the default tenant below.
    if (pathname === '/') {
      return NextResponse.redirect(new URL('/admin', request.url))
    }
    if (isAdminPath) return guardAdmin(request)
  } else if (isAdminPath) {
    // Local dev keeps /admin on localhost (no subdomain needed).
    if (isLocal) return guardAdmin(request)
    // Public hosts: admin does not exist → 404.
    const url = request.nextUrl.clone()
    url.pathname = '/admin-not-available' // unmatched route → renders not-found (404)
    return NextResponse.rewrite(url)
  }

  // ── Legacy URLs: /project/{slug}... → /{slug}... (301, keeps old links/SEO) ─
  if (pathname === '/project' || pathname.startsWith('/project/')) {
    const url = request.nextUrl.clone()
    url.pathname = pathname.slice('/project'.length) || '/'
    return NextResponse.redirect(url, 301)
  }

  // ── Tenant rewrite: prefix every public path with the host's company ─────
  const companySlug = companySlugFromHost(host)
  const url = request.nextUrl.clone()
  url.pathname = `/${companySlug}${pathname === '/' ? '' : pathname}`
  return NextResponse.rewrite(url)
}

export const config = {
  // Run on every request except Next internals, API routes and static files
  // (anything with a dot: /favicon.ico, /sitemap.xml, /images/…). API routes
  // resolve their tenant from the Host header themselves.
  matcher: ['/((?!api|_next|.*\\..*).*)'],
}
