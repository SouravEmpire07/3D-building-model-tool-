// Bilinear interpolation of pixel coordinates to lat/lng using 4 georeferenced corners.
// geoBounds order: [NW, NE, SE, SW] each as [lng, lat] — matches MapLibre image source spec.
// Supports rotated images because geo_bounds already encodes the rotated corners.
//
// Y-axis note: Leaflet CRS.Simple stores polygon vertices as [lng, lat] where lat=0 is the
// BOTTOM of the image and lat=imageHeight is the TOP. So py=imageHeight → top of image → v=0
// (NW/NE), and py=0 → bottom of image → v=1 (SW/SE). We must invert v to match screen coords.
export function pixelToLatLng(
  px: number,
  py: number,
  imageWidth: number,
  imageHeight: number,
  geoBounds: number[][]
): [number, number] {
  const u = px / imageWidth
  const v = 1 - py / imageHeight   // invert: Leaflet y=0 is bottom, y=H is top
  const [nw, ne, se, sw] = geoBounds
  const lng = (1 - u) * (1 - v) * nw[0] + u * (1 - v) * ne[0] + u * v * se[0] + (1 - u) * v * sw[0]
  const lat = (1 - u) * (1 - v) * nw[1] + u * (1 - v) * ne[1] + u * v * se[1] + (1 - u) * v * sw[1]
  return [lng, lat]
}
