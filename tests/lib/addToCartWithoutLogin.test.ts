import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Add to cart without login (2026-12-18 buyer UX review, U2).
//
// Tapping "+ Add" used to open the login form, so a first-time buyer met a
// password before they had even seen their cart — the biggest drop-off in the
// buyer journey. The cart lives on the phone (localStorage) and is not tied to
// an account, so adding needs no login. Login is asked once, at "Place order",
// where the order must belong to someone.
//
// The suite runs in node (no DOM), so this guards the wiring in the source.

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

const ADD_SCREENS = [
  'src/app/consumer/page.tsx', // home feed cards
  'src/app/consumer/produce/[id]/page.tsx', // product page
  'src/app/consumer/harvest/[harvestId]/page.tsx', // harvest page
  'src/components/consumer/FreshHarvestsTable.tsx', // fresh-harvest list
  'src/components/region/tabs/BrowseProduceTab.tsx', // region page
  'src/components/farmer/tabs/ProduceTab.tsx', // farmer profile page
]

describe('adding to the cart never asks for login', () => {
  for (const file of ADD_SCREENS) {
    it(file, () => {
      expect(src(file)).not.toMatch(/requireAuth\s*\(/)
    })
  }
})

describe('placing an order still needs login', () => {
  it('both "Place order" buttons in the cart go through requireAuth', () => {
    const cart = src('src/components/consumer/Cart.tsx')
    expect(cart).toMatch(/requireAuth\(\(\) => \(single \? handleRazorpayOrderFarmer/)
    expect(cart).toMatch(/requireAuth\(\(\) => handleCodOrderFarmer\(group\)\)/)
  })
  it('following a farmer still needs login', () => {
    expect(src('src/components/farmer/FarmCover.tsx')).toMatch(/requireAuth\(/)
  })
  it('the cart is one phone-wide key, so logging in at checkout keeps it', () => {
    const cart = src('src/components/consumer/Cart.tsx')
    expect(cart).toMatch(/const CART_KEY = 'yff_cart_v1'/)
    expect(src('src/lib/ConsumerAuthContext.tsx')).not.toMatch(/yff_cart_v1|CART_KEY/)
  })
})
