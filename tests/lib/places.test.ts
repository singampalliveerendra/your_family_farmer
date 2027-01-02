import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { findPlaces, placeNear, villagePoint } from '@/lib/places'
import { mergeSuggestions, parsePhoton } from '@/components/LocationSearch'
import { TILE, tilesFor, toLatLng, toPixels } from '@/lib/mapTiles'
import { locate } from '@/lib/gps'
import { haversineKm } from '@/lib/location'

// Every city, town and village of AP + Telangana, and the exact spot on a map
// (owner, 2026-12-26). Before: 172 towns, and one of two same-named villages.
const GUDEM = { lat: 16.8, lng: 81.5 }
const VIZAG = { lat: 17.7, lng: 83.2 }
const src = (p: string) => readFileSync(p, 'utf8')

describe('search any place', () => {
  it('knows the villages the built-in towns missed, with mandal and district', () => {
    for (const [q, district] of [['Sabbavaram', 'Anakapalli'], ['Yadavolu', 'East Godavari'], ['Padmanabham', 'Visakhapatnam'], ['Parawada', 'Anakapalli']]) {
      expect(findPlaces(q)[0], q).toMatchObject({ district })
    }
  })
  it('shows every village of one name, the nearest first', () => {
    const near = findPlaces('Pentapadu', GUDEM)
    expect(near[0].district).toBe('West Godavari')
    expect(near.map((p) => p.district)).toContain('Nellore')
    expect(findPlaces('Anandapuram', VIZAG)[0].mandal).toBe('Anandapuram')
  })
  it('understands everyday names, other spellings and Telugu letters', () => {
    expect(findPlaces('vizag')[0].name).toBe('Visakhapatnam')
    expect(findPlaces('Bheemili')[0].mandal).toBe('Bheemunipatnam')
    expect(findPlaces('Bheemavaram', GUDEM)[0].name).toBe('Bhimavaram')
    expect(findPlaces('భీమవరం', GUDEM)[0].name).toBe('Bhimavaram')
    expect(findPlaces('సబ్బవరం')[0].name).toBe('Sabbavaram')
  })
  it('takes the mandal or district after the name', () => {
    expect(findPlaces('Anandapuram, Visakhapatnam')[0].district).toBe('Visakhapatnam')
  })
  it('a city comes before a village of the same name', () => {
    expect(findPlaces('Hyderabad')[0].kind).toBe('c')
    expect(findPlaces('Eluru')[0].kind).toBe('c')
  })
  it('junk and one letter give nothing', () => {
    for (const q of ['', 'a', '  ', '!!']) expect(findPlaces(q)).toEqual([])
  })
})

describe('the village at a point', () => {
  it('names the village, not the nearest big town', () => {
    expect(placeNear(17.7905, 83.1245)?.name).toBe('Sabbavaram')
    expect(placeNear(16.8142, 81.5288)?.name).toBe('Tadepalligudem')
  })
  it('says nothing far outside the two states', () => {
    expect(placeNear(12.97, 77.59)).toBeNull()
    expect(placeNear(NaN, 81)).toBeNull()
  })
})

describe('a farm with no pin', () => {
  it('uses the typed village and district', () => {
    expect(haversineKm(villagePoint('Vizag', '')!.lat, villagePoint('Vizag', '')!.lng, 17.6868, 83.2185)).toBeLessThan(10)
    expect(villagePoint('Peda kapavaram', 'West Godavari')).toMatchObject({ lat: 16.648 })
  })
  it('does not guess between far-apart villages of one name', () => {
    expect(villagePoint('Anandapuram', '')).toBeNull()
    expect(villagePoint('', 'Eluru')).toBeNull()
  })
})

describe('streets and landmarks from the online map', () => {
  const f = (properties: object, coordinates = [83.2, 17.7]) => ({ properties, geometry: { coordinates } })
  it('keeps shops, streets and temples; drops mandal borders and other states', () => {
    const r = parsePhoton({ features: [
      f({ name: 'RK Beach', osm_value: 'beach', city: 'Visakhapatnam', county: 'Visakhapatnam Urban Mandal', state: 'Andhra Pradesh' }),
      f({ name: 'Sabbavaram Mandal', osm_value: 'administrative', state: 'Andhra Pradesh' }),
      f({ name: 'Puri', state: 'Odisha' }),
    ] })
    expect(r.map((x) => x.name)).toEqual(['RK Beach'])
    expect(r[0].subtitle).toBe('Visakhapatnam, Visakhapatnam Urban')
  })
  it('two villages of one name both stay; the same place twice does not', () => {
    const at = (lat: number, lng: number) => ({ name: 'Pentapadu', subtitle: '', lat, lng })
    expect(mergeSuggestions([at(16.785, 81.526)], [at(14.12, 79.89), at(16.786, 81.527)])).toHaveLength(2)
  })
})

describe('map maths', () => {
  it('pixels and back give the same place', () => {
    const p = toLatLng(toPixels(GUDEM, 17), 17)
    expect(p.lat).toBeCloseTo(GUDEM.lat, 6)
    expect(p.lng).toBeCloseTo(GUDEM.lng, 6)
  })
  it('the pictures cover the whole box', () => {
    const t = tilesFor(GUDEM, 16, 390, 400)
    expect(Math.min(...t.map((x) => x.left))).toBeLessThanOrEqual(0)
    expect(Math.max(...t.map((x) => x.left + TILE))).toBeGreaterThanOrEqual(390)
    expect(Math.max(...t.map((x) => x.top + TILE))).toBeGreaterThanOrEqual(400)
    expect(t.length).toBeLessThanOrEqual(9)
  })
})

describe('current location', () => {
  const geo = (steps: Array<{ after: number; accuracy?: number; code?: number }>) => {
    const clearWatch = vi.fn()
    return { clearWatch, watchPosition: (ok: PositionCallback, bad: PositionErrorCallback) => {
      for (const s of steps) setTimeout(() => (s.code ? bad({ code: s.code } as GeolocationPositionError) : ok({ coords: { latitude: 17, longitude: 83, accuracy: s.accuracy } } as GeolocationPosition)), s.after)
      return 7
    } } as unknown as Geolocation & { clearWatch: ReturnType<typeof vi.fn> }
  }
  it('waits for a good fix instead of taking the first rough one, and stops the GPS', async () => {
    vi.useFakeTimers()
    const g = geo([{ after: 100, accuracy: 1800 }, { after: 3000, accuracy: 12 }])
    const p = locate(g)
    await vi.advanceTimersByTimeAsync(3100)
    expect(await p).toMatchObject({ ok: true, fix: { accuracy: 12 } })
    expect(g.clearWatch).toHaveBeenCalledWith(7)
    vi.useRealTimers()
  })
  it('gives the best it has after 8 seconds', async () => {
    vi.useFakeTimers()
    const p = locate(geo([{ after: 100, accuracy: 900 }, { after: 2000, accuracy: 400 }, { after: 4000, accuracy: 700 }]))
    await vi.advanceTimersByTimeAsync(8200)
    expect(await p).toMatchObject({ ok: true, fix: { accuracy: 400 } })
    vi.useRealTimers()
  })
  it('the shop takes a good-enough fix at once, a rough one within 4 seconds', async () => {
    vi.useFakeTimers()
    const took = async (steps: Parameters<typeof geo>[0]) => {
      const start = Date.now()
      let end = 0
      const p = locate(geo(steps), 'quick').then((r) => { end = Date.now() - start; return r })
      await vi.advanceTimersByTimeAsync(21000)
      return { r: await p, ms: end }
    }
    expect(await took([{ after: 300, accuracy: 120 }])).toMatchObject({ ms: 300, r: { fix: { accuracy: 120 } } })
    expect(await took([{ after: 300, accuracy: 600 }])).toMatchObject({ ms: 1800, r: { fix: { accuracy: 600 } } })
    // A mobile tower's guess could name the wrong village: give it a little longer.
    expect(await took([{ after: 300, accuracy: 3000 }, { after: 2500, accuracy: 400 }])).toMatchObject({ ms: 2500, r: { fix: { accuracy: 400 } } })
    expect(await took([{ after: 300, accuracy: 3000 }])).toMatchObject({ ms: 4300, r: { fix: { accuracy: 3000 } } })
    vi.useRealTimers()
  })
  it('says when it is blocked, missing or never answers', async () => {
    vi.useFakeTimers()
    const denied = locate(geo([{ after: 10, code: 1 }])), silent = locate(geo([]))
    await vi.advanceTimersByTimeAsync(20100)
    expect(await denied).toEqual({ ok: false, error: 'denied' })
    expect(await silent).toEqual({ ok: false, error: 'failed' })
    expect(await locate(undefined)).toEqual({ ok: false, error: 'unsupported' })
    vi.useRealTimers()
  })
})

describe('wiring', () => {
  it('a farm has the map (farmer and moderator); a buyer never sees it', () => {
    for (const p of ['src/app/consumer/page.tsx', 'src/app/farmer/dashboard/page.tsx', 'src/components/moderator/ModeratorFarmerForm.tsx']) {
      if (p.includes('consumer')) expect(src(p), p).not.toMatch(/LocationPin |setPin\(|on the map/)
      else expect(src(p), p).toContain('<LocationPin')
      expect(src(p), p).not.toContain('getCurrentPosition')
    }
  })
  it("the buyer's current location and searched place are saved without opening the map; the farm's still opens it", () => {
    expect(src('src/app/consumer/page.tsx')).toContain('onSelect={onSet}')
    const gps = (s: string) => s.slice(s.indexOf('await locate('), s.indexOf('await locate(') + 900)
    const buyer = gps(src('src/app/consumer/page.tsx')).split('return (\n')[0]
    expect(buyer).toContain("locate(undefined, 'quick')")
    expect(buyer).toContain('onSet(r.fix.lat, r.fix.lng')
    for (const p of ['src/app/farmer/dashboard/page.tsx', 'src/components/moderator/ModeratorFarmerForm.tsx']) {
      expect(gps(src(p)), p).toContain('setPin(r.fix)')
      expect(src(p), p).toContain('await locate()') // a farm's pin stays exact
    }
  })
  it('a position goes only to our own server, except a ~10 km hint to the street search', () => {
    expect(src('src/components/LocationPin.tsx')).not.toMatch(/https?:\/\//)
    expect(src('src/components/LocationSearch.tsx')).toContain("url.searchParams.set('lat', near.lat.toFixed(1))")
  })
  it('the map credits OpenStreetMap, as its licence asks', () => {
    expect(src('src/components/PinMap.tsx')).toContain('© OpenStreetMap')
  })
  it('farmers with no location are reminded', () => {
    expect(src('src/app/farmer/dashboard/page.tsx')).toContain("L('Set your farm location'")
  })
  it('the place list travels with every route that reads it', () => {
    const cfg = src('next.config.ts')
    for (const r of ['/api/places/search', '/api/places/near', '/api/produce', '/api/farm-areas', '/api/orders/place']) expect(cfg).toContain(`"${r}"`)
  })
})
