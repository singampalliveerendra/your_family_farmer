/* The little maths behind the pin map: latitude/longitude ⇄ pixels on the
 * standard 256 px web map (Web Mercator), and which pictures to show. */

export const TILE = 256
export const MIN_ZOOM = 5
export const MAX_ZOOM = 19
export type Point = { x: number; y: number }
export type LatLng = { lat: number; lng: number }

export function toPixels({ lat, lng }: LatLng, zoom: number): Point {
  const size = TILE * 2 ** zoom
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size }
}

export function toLatLng({ x, y }: Point, zoom: number): LatLng {
  const size = TILE * 2 ** zoom
  const n = Math.PI - (2 * Math.PI * y) / size
  return { lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lng: (x / size) * 360 - 180 }
}

export type Tile = { key: string; url: string; left: number; top: number }

/** The map pictures covering a w × h box whose middle is `center`. */
export function tilesFor(center: LatLng, zoom: number, w: number, h: number): Tile[] {
  const c = toPixels(center, zoom)
  const left = c.x - w / 2, top = c.y - h / 2
  const max = 2 ** zoom
  const out: Tile[] = []
  for (let ty = Math.floor(top / TILE); ty * TILE < top + h; ty++) {
    for (let tx = Math.floor(left / TILE); tx * TILE < left + w; tx++) {
      if (tx < 0 || ty < 0 || tx >= max || ty >= max) continue
      out.push({ key: `${zoom}/${tx}/${ty}`, url: `https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`, left: Math.round(tx * TILE - left), top: Math.round(ty * TILE - top) })
    }
  }
  return out
}
