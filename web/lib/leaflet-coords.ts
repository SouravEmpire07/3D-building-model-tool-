import type { LatLngExpression } from 'leaflet'

export type PixelCoord = [number, number]

export function toLeafletCoords(dbCoords: PixelCoord[]): LatLngExpression[] {
  return dbCoords.map(([x, y]) => [y, x] as [number, number])
}

export function fromLeafletCoords(latlngs: { lat: number; lng: number }[]): PixelCoord[] {
  return latlngs.map((ll) => [Math.round(ll.lng), Math.round(ll.lat)])
}
