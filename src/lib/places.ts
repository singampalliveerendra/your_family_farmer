import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { haversineKm, type PlaceState } from '@/lib/location'
import { soundKey } from '@/lib/teluguTranslit'

/* SERVER ONLY. Every city, town, village, hamlet and city area of Andhra
 * Pradesh and Telangana (~77,000, data/places.tsv, built by
 * scripts/build-places.py from OpenStreetMap and GeoNames), each with its
 * mandal and district (owner, 2026-12-26: "all cities and villages"). The
 * phone never downloads the list; it asks /api/places/search and /near.
 *
 * Names are matched by how they SOUND (teluguTranslit.ts), so "Bhimavaram",
 * "Bheemavaram" and "భీమవరం" are the same word. */

export type PlaceKind = 'c' | 't' | 's' | 'n' | 'v' | 'h' | 'l'
export type Place = {
  name: string
  te: string
  kind: PlaceKind
  lat: number
  lng: number
  mandal: string
  district: string
  state: PlaceState
}
type Row = Place & { keys: string[]; ctx: string[] }

// What people say → the name on the map.
const NICKNAMES: Record<string, string> = {
  vizag: 'Visakhapatnam', waltair: 'Visakhapatnam', bheemili: 'Bhimunipatnam', bheemunipatnam: 'Bhimunipatnam',
  rajahmundry: 'Rajamahendravaram', cuddapah: 'Kadapa', bezawada: 'Vijayawada', anantapuram: 'Anantapur',
}
const NICK_KEYS = Object.entries(NICKNAMES).map(([k, v]) => [soundKey(k), soundKey(v)] as const)

const KIND_RANK: Record<PlaceKind, number> = { c: 0, t: 1, s: 2, v: 3, n: 4, h: 5, l: 6 }
const NEARBY_KM = 40
const CELL = 10 // grid cells per degree (~11 km)

let cache: { rows: Row[]; grid: Map<string, Row[]>; byName: Map<string, Row[]> } | null = null

/** A missing list must never take the shop down: no list, no matches. */
function readList(): string {
  try {
    return readFileSync(join(process.cwd(), 'data', 'places.tsv'), 'utf8')
  } catch (e) {
    console.error('[YFF places] could not read the place list:', e)
    return ''
  }
}

function load() {
  if (cache) return cache
  const areas: Array<{ mandal: string; district: string; state: PlaceState; ctx: string[] }> = []
  const rows: Row[] = []
  const grid = new Map<string, Row[]>()
  const byName = new Map<string, Row[]>()
  const add = (m: Map<string, Row[]>, k: string, r: Row) => { const l = m.get(k); if (l) l.push(r); else m.set(k, [r]) }
  for (const line of readList().split('\n')) {
    if (!line || line[0] === '#') continue
    if (line[0] === '@') {
      const [mandal, district, state] = line.slice(1).split('\t')
      areas.push({
        mandal, district, state: state === 'TG' ? 'TG' : 'AP',
        ctx: soundKey(`${mandal} ${district} ${state === 'TG' ? 'Telangana' : 'Andhra Pradesh'}`).split(' '),
      })
      continue
    }
    const [name, te, kind, lat, lng, area, alts] = line.split('\t')
    const a = areas[Number(area)]
    if (!a) continue
    const keys = [soundKey(name)]
    for (const alt of alts ? alts.split('|') : []) { const k = soundKey(alt); if (k && !keys.includes(k)) keys.push(k) }
    const row: Row = { name, te, kind: kind as PlaceKind, lat: Number(lat), lng: Number(lng), mandal: a.mandal, district: a.district, state: a.state, keys, ctx: a.ctx }
    rows.push(row)
    add(grid, `${Math.floor(row.lat * CELL)},${Math.floor(row.lng * CELL)}`, row)
    for (const k of new Set(keys.map(squash))) add(byName, k, row)
  }
  cache = { rows, grid, byName }
  return cache
}

const toPlace = ({ name, te, kind, lat, lng, mandal, district, state }: Row): Place => ({ name, te, kind, lat, lng, mandal, district, state })
const squash = (s: string) => s.replace(/ /g, '')

/** 0 the whole name, 1 starts with it, 2 a later word starts with it, 3 inside; null no match. */
function nameMatch(row: Row, q: string, qs: string): number | null {
  let best: number | null = null
  for (const k of row.keys) {
    const ks = squash(k)
    const m = ks === qs ? 0 : ks.startsWith(qs) ? 1 : k.includes(` ${q}`) ? 2 : qs.length >= 4 && ks.includes(qs) ? 3 : null
    if (m !== null && (best === null || m < best)) best = m
  }
  return best
}

/**
 * Places for what was typed, best first. The last words may name the mandal,
 * district or state ("Anandapuram Visakhapatnam"). `near` (roughly where the
 * person is) puts the nearest of several villages with one name first.
 */
export function findPlaces(query: string, near: { lat: number; lng: number } | null = null, limit = 12): Place[] {
  const text = query.replace(/[,;/()]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  if (squash(text).length < 2) return []
  const words = soundKey(text).split(' ').filter(Boolean)
  if (!words.length || squash(words.join('')).length < 2) return []

  const hits = new Map<Row, number>()
  const consider = (name: string[], ctx: string[], penalty: number) => {
    const q = name.join(' ')
    const wanted = new Set([q])
    for (const [nick, real] of NICK_KEYS) if (nick === q || (q.length >= 3 && nick.startsWith(q))) wanted.add(real)
    for (const w of wanted) {
      const ws = squash(w)
      if (ws.length < 2) continue
      for (const row of load().rows) {
        if (ctx.length && !ctx.every((c) => row.ctx.some((x) => x.startsWith(c)))) continue
        const m = nameMatch(row, w, ws)
        if (m === null) continue
        const score = m + penalty
        const had = hits.get(row)
        if (had === undefined || score < had) hits.set(row, score)
      }
    }
  }
  consider(words, [], 0)
  // "Name, mandal/district": the shorter the name part, the weaker the guess.
  for (let i = words.length - 1; i >= 1; i--) consider(words.slice(0, i), words.slice(i), 0)

  const km = (r: Row) => (near ? haversineKm(near.lat, near.lng, r.lat, r.lng) : 0)
  const sorted = [...hits.entries()]
    .map(([row, score]) => ({ row, score, km: km(row) }))
    .sort((a, b) =>
      a.score - b.score ||
      // Half-typed names: places around the person first.
      (near && a.score > 0 ? Number(a.km > NEARBY_KM) - Number(b.km > NEARBY_KM) : 0) ||
      // A city or town of that name is what most people mean…
      Number(KIND_RANK[a.row.kind] > 1) - Number(KIND_RANK[b.row.kind] > 1) ||
      // …then the closest one, then the bigger.
      a.km - b.km || KIND_RANK[a.row.kind] - KIND_RANK[b.row.kind] || a.row.name.localeCompare(b.row.name))

  // The two sources sometimes hold one place twice, a little apart.
  const out: Row[] = []
  for (const { row } of sorted) {
    if (out.length >= limit) break
    const twin = out.some((o) => o.keys[0] === row.keys[0] && o.district === row.district &&
      (o.mandal === row.mandal || KIND_RANK[o.kind] === 0) && haversineKm(o.lat, o.lng, row.lat, row.lng) < (KIND_RANK[o.kind] === 0 ? 15 : 4))
    if (!twin) out.push(row)
  }
  return out.map(toPlace)
}

/** The village or city area a point is in (the closest one), or null far outside AP and Telangana. */
export function placeNear(lat: number, lng: number): (Place & { km: number }) | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const { grid } = load()
  const y = Math.floor(lat * CELL), x = Math.floor(lng * CELL)
  let best: Row | null = null
  let bestKm = Infinity
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    for (const row of grid.get(`${y + i},${x + j}`) ?? []) {
      if (row.kind === 'l') continue
      const km = haversineKm(lat, lng, row.lat, row.lng)
      if (km < bestKm) { best = row; bestKm = km }
    }
  }
  return best && bestKm <= 12 ? { ...toPlace(best), km: Math.round(bestKm * 10) / 10 } : null
}

/**
 * A farm with no map pin: the point of its typed village, or null when we would
 * only be guessing. The district picks between villages of one name; it may be
 * the old or the new district, so all candidates close together also count.
 */
export function villagePoint(village: string | null | undefined, district: string | null | undefined): { lat: number; lng: number } | null {
  const v = soundKey(village ?? '')
  const vs = squash(v)
  if (vs.length < 3) return null
  const names = [vs, ...NICK_KEYS.filter(([nick]) => nick === v).map(([, real]) => squash(real))]
  const all = [...new Set(names.flatMap((n) => load().byName.get(n) ?? []))]
  if (!all.length) return null
  const d = squash(soundKey(district ?? ''))
  const inDistrict = d ? all.filter((r) => squash(soundKey(r.district)) === d) : []
  const pool = (inDistrict.length ? inDistrict : all).sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind])
  const first = pool[0]
  // Cities and towns win outright: a farmer who types "Eluru" means the city.
  const sure = KIND_RANK[first.kind] <= 1 || pool.every((r) => haversineKm(first.lat, first.lng, r.lat, r.lng) <= 10)
  return sure ? { lat: first.lat, lng: first.lng } : null
}
