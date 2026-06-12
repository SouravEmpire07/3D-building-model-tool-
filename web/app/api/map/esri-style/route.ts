import { NextResponse } from 'next/server'

// Strip a stray BOM if it slipped into the env var.
const MAPTILER_KEY = (process.env.NEXT_PUBLIC_MAPTILER_KEY ?? '').replace(/^﻿/, '')

// Imagery tiles go through our server-side proxy (token injected there).
// Reference overlay is ESRI's free public service — no auth needed.
// The `streets` source powers the public map's "normal" view toggle; it ships
// hidden (visibility: none) and is revealed client-side when the user switches.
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

  if (MAPTILER_KEY) {
    sources.streets = {
      type: 'raster',
      tiles: [
        `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`,
      ],
      tileSize: 256,
      maxzoom: 22,
      attribution: '© MapTiler © OpenStreetMap contributors',
    }
  }

  const layers: unknown[] = [
    { id: 'background', type: 'background', paint: { 'background-color': '#0d1117' } },
  ]
  if (MAPTILER_KEY) {
    layers.push({ id: 'streets', type: 'raster', source: 'streets', layout: { visibility: 'none' } })
  }
  layers.push({ id: 'imagery', type: 'raster', source: 'imagery' })
  layers.push({ id: 'reference', type: 'raster', source: 'reference' })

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
