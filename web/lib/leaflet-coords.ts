import type L from 'leaflet'

// DB stores polygon_coordinates as [[x, y], ...] where x = pixels from left edge,
// y = pixels from top edge of the site plan image.
// Leaflet CRS.Simple maps: lat = y (vertical), lng = x (horizontal).

export function toLeafletCoords(stored: number[][]): [number, number][] {
  return stored.map(([x, y]) => [y, x] as [number, number])
}

export function fromLeafletCoords(latLngs: L.LatLng[]): number[][] {
  return latLngs.map((ll) => [Math.round(ll.lng), Math.round(ll.lat)])
}
