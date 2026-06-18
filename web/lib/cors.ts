import { NextRequest, NextResponse } from 'next/server'

// ─────────────────────────────────────────────────────────────────────────
// CORS for the public API (booking + lead capture endpoints).
//
// Allowed origins come from the CORS_ALLOWED_ORIGINS env var (comma-separated)
// merged with the built-in defaults below. CORS_ALLOWED_ORIGINS is read at
// request time (these are dynamic route handlers), so you can add an external
// site in the Vercel dashboard and it takes effect on the next request — no
// rebuild needed. Set CORS_ALLOWED_ORIGINS="*" to allow any origin.
//
// Admin endpoints (e.g. /api/storage) deliberately do NOT use this — they are
// same-origin only.
// ─────────────────────────────────────────────────────────────────────────

const DEFAULT_ALLOWED_ORIGINS = [
  'https://booksft.xploresft.com',
  'https://www.booksft.xploresft.com',
  'https://booksft.vercel.app',
  'http://localhost:3000',
]

function allowedOrigins(): string[] {
  const fromEnv = (process.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
    .filter((o) => o !== '*') // never honor a wildcard — explicit origins only
  return [...DEFAULT_ALLOWED_ORIGINS, ...fromEnv]
}

// Returns the value to send in Access-Control-Allow-Origin, or null if the
// request's Origin is not allowed (header omitted → browser blocks the read).
// We echo only explicitly allow-listed origins — never '*' — so credentialed
// cross-site requests can't be opened up by a stray env value.
function resolveAllowOrigin(request: NextRequest): string | null {
  const origin = request.headers.get('origin')
  if (!origin) return null // same-origin / non-browser request — no CORS needed
  return allowedOrigins().includes(origin) ? origin : null
}

export function corsHeaders(request: NextRequest): Headers {
  const headers = new Headers()
  const allow = resolveAllowOrigin(request)
  if (allow) {
    headers.set('Access-Control-Allow-Origin', allow)
  }
  // Response depends on the request Origin → keep caches correct.
  headers.set('Vary', 'Origin')
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  headers.set('Access-Control-Max-Age', '86400')
  return headers
}

// Preflight handler — export as the route's OPTIONS.
export function handleCorsPreflight(request: NextRequest): NextResponse {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request) })
}

// Wrap a POST handler so every response (success or error) carries CORS headers.
export function withCors(
  handler: (request: NextRequest) => Promise<NextResponse>,
): (request: NextRequest) => Promise<NextResponse> {
  return async (request: NextRequest) => {
    const response = await handler(request)
    corsHeaders(request).forEach((value, key) => response.headers.set(key, value))
    return response
  }
}
