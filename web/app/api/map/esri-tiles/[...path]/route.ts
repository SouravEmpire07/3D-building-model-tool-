import { type NextRequest, NextResponse } from 'next/server'

const KEY = process.env.ESRI_API_KEY!

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params

  // Reconstruct the ESRI URL from path segments, adding our server-side token.
  // path = ['basemaps-api.arcgis.com', 'arcgis', 'rest', ..., 'tile', '5', '10', '15.pbf']
  const targetUrl = new URL(`https://${path.join('/')}`)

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
