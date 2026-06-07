import type L from 'leaflet'

export function toLeafletCoords(dbCoords: number[][]): [number, number][] {
  return dbCoords.map(([x, y]) => [y, x])
}

export function fromLeafletCoords(latLngs: L.LatLng[]): number[][] {
  return latLngs.map((ll) => [Math.round(ll.lng), Math.round(ll.lat)])
}
