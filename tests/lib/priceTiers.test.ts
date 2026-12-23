import { describe, expect, it } from 'vitest'
import { buyMoreTiers } from '@/lib/priceTiers'

const en = (a: string) => a
const te = (_: string, b: string) => b
const rice = { unit: 'kg', price_tier_1_qty: 5, price_tier_1_price: 80, price_tier_2_qty: 20, price_tier_2_price: 75, price_tier_3_price: 70 }

describe('buyMoreTiers', () => {
  it('lists each quantity when buying more is cheaper', () => {
    expect(buyMoreTiers(rice, 'kg', en)).toEqual([
      { label: 'Up to 5 kg', price: 80 },
      { label: '20+ kg', price: 75 },
      { label: 'Bulk', price: 70 },
    ])
  })
  it('is empty when every quantity costs the same', () => {
    expect(buyMoreTiers({ ...rice, price_tier_2_price: 80, price_tier_3_price: 80 }, 'kg', en)).toEqual([])
  })
  it('still shows when only the bulk price differs', () => {
    expect(buyMoreTiers({ ...rice, price_tier_2_price: 80 }, 'kg', en)).toHaveLength(3)
  })
  it('is empty with one price or none', () => {
    expect(buyMoreTiers({ unit: 'kg', price_tier_1_price: 80 }, 'kg', en)).toEqual([])
    expect(buyMoreTiers({ unit: 'kg' }, 'kg', en)).toEqual([])
  })
  it('puts the Telugu "up to" after the amount', () => {
    expect(buyMoreTiers(rice, 'కేజీ', te)[0].label).toBe('5 కేజీ వరకు')
  })
  it('keeps the pack lines, and hides them when packs cost the same', () => {
    const pack = { unit: 'kg', retail_pack_size: 0.25, retail_pack_price: 25, retail_pack_tiers: [{ min_packs: 4, price: 22 }] }
    expect(buyMoreTiers(pack, 'kg', en).map((t) => t.price)).toEqual([25, 22])
    expect(buyMoreTiers({ ...pack, retail_pack_tiers: [{ min_packs: 4, price: 25 }] }, 'kg', en)).toEqual([])
  })
})
