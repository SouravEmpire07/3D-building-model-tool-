import { type NextRequest, NextResponse } from 'next/server'

const KEY = process.env.ESRI_API_KEY!

// Only this host is proxied (it is the one that needs our server-side token).
// Without this allowlist the catch-all route let a caller fetch ANY URL through our
// server (SSRF / open proxy) AND leaked the ESRI key, because we append ?token=KEY
// to whatever host the path pointed at. Lock it to the ESRI basemaps tile API only.
const ALLOWED_HOST = 'ibasemaps-api.arcgis.com'
const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params

  if (!Array.isArray(path) || path.length < 2) {
    return new NextResponse(null, { status: 400 })
  }
  // Every segment must be a plain path token — blocks encoded slashes, '..',
  // userinfo ('@'), ports, and any attempt to redirect to another host.
  if (!path.every((seg) => SAFE_SEGMENT.test(seg))) {
    return new NextResponse(null, { status: 400 })
  }
  // First segment is the host: must be exactly the ESRI basemaps host, and the
  // request must be an arcgis tile path.
  if (path[0].toLowerCase() !== ALLOWED_HOST || path[1] !== 'arcgis') {
    return new NextResponse(null, { status: 403 })
  }

  // Host is hard-coded (not taken from user input); segments are charset-validated.
  const targetUrl = new URL(`https://${ALLOWED_HOST}/${path.slice(1).join('/')}`)
  req.nextUrl.searchParams.forEach((value, key) => {
    if (key !== 'token') targetUrl.searchParams.set(key, value)
  })
  targetUrl.searchParams.set('token', KEY)

  const esriRes = await fetch(targetUrl.toString())
  if (!esriRes.ok) return new NextResponse(null, { status: esriRes.status })

  const body = await esriRes.arrayBuffer()

  return new NextResponse(body, {
    headers: {
      'Content-Type': esriRes.headers.get('Content-Type') ?? 'application/octet-stream',
      // Tiles are immutable for a given z/x/y — cache aggressively at CDN edge
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
    },
  })
}
