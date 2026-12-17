import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Client 2026-12-17: the farmer's optional minimum for LOCAL home delivery.
// The cart must show the red message for that farmer and block the order
// (the server checks again: tests/api/orders-place.test.ts). Pickup and
// cargo lines don't count toward it.
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('cart: home-delivery minimum', () => {
  const cart = read('src/components/consumer/Cart.tsx')
  it('counts only the farmer’s home-delivered, non-cargo lines', () => {
    expect(cart).toMatch(/const localShortOf = \(g: CartItem\[\]\) =>\s*localShortBy\(g\.filter\(\(it\) => deliveryOf\(it\) === 'home_delivery' && !isTransported\(it\)\)/)
  })
  it('blocks placing the order while any farmer is short', () => {
    expect(cart).toContain('const anyLocalShort = farmerGroups.some((g) => localShortOf(g).short > 0)')
    expect(cart).toMatch(/const detailsMissing = [^\n]*\|\| anyLocalShort/)
  })
  it('shows the message under that farmer’s items', () => {
    expect(cart).toContain('localMinMessage(f.farmerName, min, short)')
  })
})

describe('delivery settings screen: home-delivery minimum', () => {
  const ui = read('src/components/DeliverySettings.tsx')
  it('has the optional box, shown only once local delivery is chosen and the column exists', () => {
    expect(ui).toContain("Minimum order for home delivery (optional)")
    expect(ui).toContain('{localMinReady && f.localPaidBy && (')
  })
  it('both settings APIs say whether the column exists', () => {
    for (const p of ['src/app/api/farmer/delivery-settings/route.ts', 'src/app/api/moderator/farmers/[id]/delivery-settings/route.ts']) {
      expect(read(p)).toContain('localMinReady: localMinReady !== false')
    }
  })
})
