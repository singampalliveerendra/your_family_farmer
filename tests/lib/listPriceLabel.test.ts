import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { listPriceLabel, legacyColumnsForPack } from '@/lib/packPricing'

// A farmer sold 100 g packs for ₹100; their own list and the moderator's list
// read "₹1000/kg" (the derived per-kg column), while buyers saw ₹100/100 g
// (2026-12-19). These lists now show the pack, as buyers see it.
describe('listPriceLabel', () => {
  it('100 g pack for ₹100 on kg → ₹100/100 g pack, never ₹1000/kg', () => {
    const legacy = legacyColumnsForPack({ retail_pack_size: 0.1, retail_pack_price: 100, retail_pack_tiers: [] })
    expect(legacy.price_tier_1_price).toBe(1000) // the derived column is ₹/kg
    const saved = { unit: 'kg', retail_pack_size: '0.100', retail_pack_price: '100.00', price_tier_1_price: legacy.price_tier_1_price }
    expect(listPriceLabel(saved)).toEqual({ price: '₹100', per: '/100 g pack' })
  })
  it('250 g and 1 kg packs', () => {
    expect(listPriceLabel({ unit: 'kg', retail_pack_size: 0.25, retail_pack_price: 30, price_tier_1_price: 120 })).toEqual({ price: '₹30', per: '/250 g pack' })
    expect(listPriceLabel({ unit: 'kg', retail_pack_size: 1, retail_pack_price: 90, price_tier_1_price: 90 })).toEqual({ price: '₹90', per: '/1 kg pack' })
  })
  it('loose produce keeps ₹ per unit', () => {
    expect(listPriceLabel({ unit: 'kg', price_tier_1_price: 40 })).toEqual({ price: '₹40', per: '/kg' })
    expect(listPriceLabel({ unit: 'piece', price_tier_1_price: 12 })).toEqual({ price: '₹12', per: '/piece' })
  })
  it('no price → nothing', () => {
    expect(listPriceLabel({ unit: 'kg', price_tier_1_price: null })).toBeNull()
  })
})

describe('wiring', () => {
  it('the farmer\'s own list and the moderator\'s list use it', () => {
    expect(readFileSync('src/app/farmer/dashboard/page.tsx', 'utf8')).toContain('{listPriceLabel(row)!.price}')
    expect(readFileSync('src/app/moderator/listings/page.tsx', 'utf8')).toContain('listPriceLabel(l)')
  })
  it('the moderator list loads the pack columns (and still loads without them)', () => {
    const api = readFileSync('src/app/api/moderator/listings/route.ts', 'utf8')
    expect(api).toContain('retail_pack_size, retail_pack_price`)')
    expect(api).toContain('isPackColumnMissing(error.message)) ({ data: listings, error } = await query(LIST_COLS))')
  })
})
