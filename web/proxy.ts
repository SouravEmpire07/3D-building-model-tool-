import { createServerClient } from '@supabase/ssr'
import { type NextRequest, NextResponse } from 'next/server'
import type { Database } from '@/types/database'

// ─────────────────────────────────────────────────────────────────────────
// Host-based routing.
//
// The admin dashboard is served ONLY from the `admin.` subdomain
// (production: admin.booksft.xploresft.com). On the public apex domain
// (booksft.xploresft.com, *.vercel.app) the /admin/* paths must 404 — admin
// is invisible there. Local dev (localhost) is exempt so `localhost:3000/admin`
// keeps working without needing a subdomain.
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

  // ── Local development: no host gating, admin lives at /admin as before ──
  if (isLocal) {
    if (pathname.startsWith('/admin')) return guardAdmin(request)
    return NextResponse.next()
  }

  // ── Admin subdomain (admin.booksft.xploresft.com) ──────────────────────
  if (isAdminHost) {
    // Bare root → enter the admin app.
    if (pathname === '/') {
      return NextResponse.redirect(new URL('/admin', request.url))
    }
    return guardAdmin(request)
  }

  // ── Public apex domain: admin does not exist here → 404 ─────────────────
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const url = request.nextUrl.clone()
    url.pathname = '/admin-not-available' // unmatched route → renders not-found (404)
    return NextResponse.rewrite(url)
  }

  return NextResponse.next()
}

export const config = {
  // Run only where host-based decisions are needed: the bare root (admin
  // subdomain entry) and the admin route tree. Everything else (public pages,
  // assets, /api, /_next) bypasses the middleware entirely.
  matcher: ['/', '/admin', '/admin/:path*'],
}
