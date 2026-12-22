import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_FEED_LOCATION_FILTER, FEED_LOCATION_FILTERS, FEED_LOCATION_LABELS, isNearby, loadFeedLocationFilter, parseFeedLocationFilter, reachesBuyer, saveFeedLocationFilter } from '@/lib/feedLocation'
import { reachFor } from '@/lib/retailReach'

// Owner 2026-12-22: Fresh from farms · All products, replacing Fresh from
// farms · Remote · Both. Nearby farms come first, the rest follow, and
// produce that cannot reach the buyer stays hidden.

const BHIMAVARAM_FARM = { lat: 16.5449, lng: 81.5212 }
const TADEPALLIGUDEM_BUYER = { lat: 16.8142, lng: 81.5288, state: 'AP' as const } // ~30 km away
const BHIMAVARAM_BUYER = { lat: 16.55, lng: 81.53, state: 'AP' as const } // ~1 km away
const VIZAG_BUYER = { lat: 17.6868, lng: 83.2185, state: 'AP' as const }

const pickupOnly = { courier_type: null, delivery_radius_km: null }
const cargo = { courier_type: 'cargo', delivery_radius_km: null }
const wideLocal = { courier_type: 'local', delivery_radius_km: 50 }

const reach = (listing: object, buyer: typeof BHIMAVARAM_BUYER | null) => reachFor(listing, BHIMAVARAM_FARM, buyer)
const page = readFileSync(join(__dirname, '../../src/app/consumer/page.tsx'), 'utf8')

describe('nearby farms come first', () => {
  it('nearby = inside the farmer radius (25 km when not set)', () => {
    expect(isNearby(reach(pickupOnly, BHIMAVARAM_BUYER))).toBe(true)
    expect(isNearby(reach(cargo, BHIMAVARAM_BUYER))).toBe(true)
    expect(isNearby(reach(cargo, TADEPALLIGUDEM_BUYER))).toBe(false)
    // The farmer set 50 km — a 30 km buyer is nearby.
    expect(isNearby(reach(wideLocal, TADEPALLIGUDEM_BUYER))).toBe(true)
  })
  it('no buyer location: one list, nothing split off as "other farmers"', () => {
    expect(isNearby(reach(cargo, null))).toBe(true)
  })
  it('the page sorts nearby cards ahead of everything else on Fresh from farms', () => {
    expect(page).toMatch(/if \(distanceFilter === 'local' && a\.near !== b\.near\) return a\.near \? -1 : 1\n[\s\S]*?a\.soldOut !== b\.soldOut/)
  })
})

describe('only what can reach the buyer', () => {
  it('a Vizag buyer sees cargo produce straight away, not pickup-only', () => {
    expect(reachesBuyer(reach(cargo, VIZAG_BUYER))).toBe(true)
    expect(reachesBuyer(reach(pickupOnly, VIZAG_BUYER))).toBe(false)
    expect(reachesBuyer(reach(wideLocal, VIZAG_BUYER))).toBe(false)
  })
  it('nearby produce shows, cargo or not', () => {
    expect(reachesBuyer(reach(pickupOnly, BHIMAVARAM_BUYER))).toBe(true)
    expect(reachesBuyer(reach(cargo, BHIMAVARAM_BUYER))).toBe(true)
  })
  it('a farm with no known point stays (cannot tell, so do not hide), but not as nearby', () => {
    const r = reachFor(pickupOnly, null, TADEPALLIGUDEM_BUYER)
    expect(reachesBuyer(r)).toBe(true)
    expect(isNearby(r)).toBe(false)
  })
  it('no buyer location: nothing is hidden', () => {
    expect(reachesBuyer(reach(pickupOnly, null))).toBe(true)
    expect(reachesBuyer(reach(cargo, null))).toBe(true)
  })
})

describe('the two options', () => {
  it('Fresh from farms (default) · All products, each with a Telugu name', () => {
    expect(DEFAULT_FEED_LOCATION_FILTER).toBe('local')
    expect(FEED_LOCATION_FILTERS.map((f) => FEED_LOCATION_LABELS[f].en)).toEqual(['Fresh from farms', 'All products'])
    for (const f of FEED_LOCATION_FILTERS) expect(FEED_LOCATION_LABELS[f].te.trim()).not.toBe('')
    expect(page).toContain('FEED_LOCATION_FILTERS.map(')
  })
})

// Client 2026-11-13: the buyer's pick stays until they close the app.
describe('the pick sticks for the session', () => {
  const store = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
  }
  it('saved, then read back on the next open of the page', () => {
    const s = store()
    expect(loadFeedLocationFilter(s)).toBe('local')
    saveFeedLocationFilter(s, 'all')
    expect(loadFeedLocationFilter(s)).toBe('all')
  })
  it('an old Remote pick opens All products', () => {
    expect(parseFeedLocationFilter('far')).toBe('all')
  })
  it('junk, nothing, or blocked storage → Fresh from farms, never a crash', () => {
    expect(parseFeedLocationFilter('25')).toBe('local')
    expect(parseFeedLocationFilter(null)).toBe('local')
    expect(loadFeedLocationFilter(null)).toBe('local')
    const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(loadFeedLocationFilter(blocked)).toBe('local')
    expect(() => saveFeedLocationFilter(blocked, 'all')).not.toThrow()
  })
  it('kept in sessionStorage (cleared when the app closes), not localStorage', () => {
    expect(page).toMatch(/loadFeedLocationFilter\(sessionStore\(\)\)/)
    expect(page).toMatch(/saveFeedLocationFilter\(sessionStore\(\), f\)/)
    expect(page).not.toMatch(/localStorage[^\n]*yff_feed_location_filter/)
  })
})
