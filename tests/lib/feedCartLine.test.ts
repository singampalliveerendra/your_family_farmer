import { describe, it, expect } from 'vitest'
import { feedCartLine } from '@/lib/feedCartLine'

const item = {
  id: 'l1', name: 'Brinjal', unit: 'kg', sale_step: 0.25, shelf_life_days: 4, price_tier_1_price: 20,
  courier_type: 'cargo', cargo_services: ['VRL Logistics'], delivery_paid_by: 'buyer',
}
const farmer = { id: 'f1', name: 'Vinay', village: 'Pentapadu', slug: 'vinay' }
const harvest = { id: 'h1', harvested_at: '2026-12-20T04:00:00Z', shelf_life_days: null, unit: null }

describe('feedCartLine: one cart line for the cards and the slider', () => {
  it('ties the line to the pick, with the listing shelf life when the pick has none', () => {
    const l = feedCartLine({ item, farmer, harvest, stockQty: 12 })
    expect(l).toMatchObject({ listingId: 'l1', harvestId: 'h1', harvestedAt: harvest.harvested_at, shelfLifeDays: 4, stockQty: 12, saleStep: 0.25, pricePerKg: 20, farmerId: 'f1' })
  })
  it('carries cargo and transport, so a far-away buyer checks out correctly', () => {
    const l = feedCartLine({ item, farmer, harvest, stockQty: 12, transport: { charge: 80, state: 'AP' } })
    expect(l).toMatchObject({ courierType: 'cargo', cargoServices: ['VRL Logistics'], transportCharge: 80, transportState: 'AP' })
    expect(feedCartLine({ item, farmer, harvest, stockQty: 12 })).not.toHaveProperty('transportCharge')
  })
  it('produce with no logged pick is keyed by the listing', () => {
    expect(feedCartLine({ item, farmer, stockQty: 5 })).not.toHaveProperty('harvestId')
  })
  it('untracked stock does not cap the line', () => {
    expect(feedCartLine({ item, farmer, stockQty: null }).stockQty).toBeUndefined()
  })
  it('a pre-order has no stock cap and claims no harvest time', () => {
    const l = feedCartLine({ item, farmer, harvest, stockQty: 0, preorder: { expectedDate: '2026-12-25' } })
    expect(l).toMatchObject({ harvestId: 'h1', preorder: true, preorderExpectedDate: '2026-12-25' })
    expect(l.stockQty).toBeUndefined()
    expect(l).not.toHaveProperty('harvestedAt')
  })
})
