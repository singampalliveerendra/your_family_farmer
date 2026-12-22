import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  BUYER_VIEW_COOKIE,
  parseBuyerView,
  sellerDashboardPath,
  sellerSwitchTargets,
} from '@/lib/buyerView'

// The buyer-view marker says "this shopper is really a seller who switched
// across". Two things read it: the amber bar that carries them back to their
// dashboard, and farmer logout, which uses it to take the borrowed buyer
// session down on a shared phone. Both go wrong quietly if the parsing or the
// path rules drift, so they are pinned here.

describe('parseBuyerView', () => {
  // USE: the two seller surfaces, the only values the API ever writes.
  it('accepts the two seller roles', () => {
    expect(parseBuyerView('farmer')).toBe('farmer')
    expect(parseBuyerView('aggregator')).toBe('aggregator')
  })

  // USE: the cookie is client-writable by design (the bar must render without a
  // round-trip), so anything at all can arrive in it. Nothing but the two known
  // values may pass — and it grants no access either way: the buyer session is
  // a separate HTTP-only, HMAC-signed cookie.
  it('rejects anything else, including junk a user could type in', () => {
    expect(parseBuyerView('moderator')).toBeNull()
    expect(parseBuyerView('FARMER')).toBeNull()
    expect(parseBuyerView('')).toBeNull()
    expect(parseBuyerView(undefined)).toBeNull()
    expect(parseBuyerView(null)).toBeNull()
  })

  // USE: the name is shared between the API route (which sets the cookie) and
  // the browser helpers (which read it). A rename on one side only would leave
  // the bar permanently invisible.
  it('keeps the cookie name stable', () => {
    expect(BUYER_VIEW_COOKIE).toBe('yff_buyer_view')
  })
})

describe('sellerDashboardPath', () => {
  // USE: an aggregator sent to /farmer/dashboard gets bounced to their own URL;
  // the round trip is visible on 4G and reads as a broken link.
  it('sends each seller back to their own dashboard', () => {
    expect(sellerDashboardPath('farmer')).toBe('/farmer/dashboard')
    expect(sellerDashboardPath('aggregator')).toBe('/aggregator/dashboard')
  })
})

describe('sellerSwitchTargets', () => {
  // USE: the farmer ⚙️ Settings "Switch role" list (client card 2026-09-25) —
  // the other seller login plus delivery, never the role they are already in.
  it('offers a farmer the aggregator login and delivery', () => {
    expect(sellerSwitchTargets('farmer')).toEqual([
      { role: 'aggregator', href: '/aggregator/login' },
      { role: 'rider', href: '/rider' },
    ])
  })

  // USE: an aggregator holds the farmer cookie, and /farmer/login bounces a live
  // cookie to the dashboard — without ?switch=1 the tap would look ignored.
  it('offers an aggregator the farmer login with ?switch=1, and delivery', () => {
    expect(sellerSwitchTargets('aggregator')).toEqual([
      { role: 'farmer', href: '/farmer/login?switch=1' },
      { role: 'rider', href: '/rider' },
    ])
  })
})

describe('no "Buyer view" bar on top (owner, 2026-12-22)', () => {
  const read = (f: string) => readFileSync(join(__dirname, '../..', f), 'utf8')
  it('is gone, and the ways back to the dashboard stay: My Store and Settings', () => {
    expect(read('src/app/layout.tsx')).not.toMatch(/BuyerViewBar/)
    expect(read('src/components/BottomNav.tsx')).toMatch(/sellerRole \?[\s\S]*sellerDashboardPath\(sellerRole\)[\s\S]*My Store/)
    expect(read('src/app/consumer/settings/page.tsx')).toMatch(/sellerDashboardPath\(sellerRole\)/)
  })
})
