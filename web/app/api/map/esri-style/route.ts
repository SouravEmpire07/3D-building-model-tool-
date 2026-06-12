import { NextResponse } from 'next/server'

// Imagery tiles go through our server-side proxy (token injected there).
// Reference overlay is ESRI's free public service — no auth needed.
// The `streets` source/layer for the "Map" view toggle is added client-side
// in MaplibreMap.tsx so that NEXT_PUBLIC_MAPTILER_KEY is reliably available.
function buildStyle() {
  const sources: Record<string, unknown> = {
    imagery: {
      type: 'raster',
      tiles: [
        '/api/map/esri-tiles/ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 23,
      attribution: '© Esri, Maxar, Earthstar Geographics',
    },
    reference: {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© Esri',
    },
  }

  const layers: unknown[] = [
    { id: 'background', type: 'background', paint: { 'background-color': '#0d1117' } },
    { id: 'imagery', type: 'raster', source: 'imagery' },
    { id: 'reference', type: 'raster', source: 'reference' },
  ]

  return { version: 8, sources, layers }
}

export async function GET() {
  if (!process.env.ESRI_API_KEY) {
    return NextResponse.json({ error: 'ESRI_API_KEY not configured' }, { status: 500 })
  }
  return NextResponse.json(buildStyle(), {
    headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=86400' },
  })
}
