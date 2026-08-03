// Shared pure geometry for site-plan surfaces (public SitePlanViewer and the
// admin Site View). Coordinate convention: see CLAUDE.md "Polygon Coordinates" —
// DB y is Leaflet lat (0 = image BOTTOM), SVG y runs top-down, so we flip.

/**
 * Build an SVG path for a polygon with rounded corners. Each vertex is replaced
 * by a quadratic curve tucked in by `radius` along both adjacent edges (clamped
 * to half the shorter edge so small plots don't self-overlap).
 */
export function roundedPolygonPath(pts: [number, number][], radius: number): string {
  const n = pts.length
  if (n < 3) return ''
  let d = ''
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n]
    const curr = pts[i]
    const next = pts[(i + 1) % n]
    const v1x = prev[0] - curr[0]
    const v1y = prev[1] - curr[1]
    const v2x = next[0] - curr[0]
    const v2y = next[1] - curr[1]
    const len1 = Math.hypot(v1x, v1y) || 1
    const len2 = Math.hypot(v2x, v2y) || 1
    const r = Math.min(radius, len1 / 2, len2 / 2)
    const p1x = curr[0] + (v1x / len1) * r
    const p1y = curr[1] + (v1y / len1) * r
    const p2x = curr[0] + (v2x / len2) * r
    const p2y = curr[1] + (v2y / len2) * r
    d += `${i === 0 ? 'M' : 'L'} ${p1x.toFixed(2)} ${p1y.toFixed(2)} Q ${curr[0].toFixed(2)} ${curr[1].toFixed(2)} ${p2x.toFixed(2)} ${p2y.toFixed(2)} `
  }
  return d + 'Z'
}

export function normalizePolygon(coords: [number, number][] | null, imageW: number, imageH: number): [number, number][] | null {
  if (!Array.isArray(coords) || coords.length < 3) return null

  const normalized: [number, number][] = []
  for (const coord of coords) {
    if (!Array.isArray(coord) || coord.length < 2) return null
    const x = Number(coord[0])
    // DB stores lat from Leaflet CRS.Simple where lat=0 is image bottom and
    // lat=imageH is image top. SVG y-axis runs top-to-bottom, so we flip.
    const y = Number(coord[1])
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    normalized.push([
      Math.min(Math.max(x, 0), imageW),
      Math.min(Math.max(imageH - y, 0), imageH),
    ])
  }

  return normalized
}

/** Area-weighted centroid of a polygon (falls back to vertex average for
 * degenerate/collinear rings). Used to anchor plot labels. */
export function polygonCentroid(pts: [number, number][]): [number, number] {
  const n = pts.length
  let area = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < n; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % n]
    const cross = x1 * y2 - x2 * y1
    area += cross
    cx += (x1 + x2) * cross
    cy += (y1 + y2) * cross
  }
  if (Math.abs(area) < 1e-6) {
    let sx = 0
    let sy = 0
    for (const [x, y] of pts) { sx += x; sy += y }
    return [sx / n, sy / n]
  }
  const f = 1 / (3 * area)
  return [cx * f, cy * f]
}
