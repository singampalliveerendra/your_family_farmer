import { describe, expect, it } from 'vitest'
import { buyMoreTiers } from '@/lib/priceTiers'
import { getTierPrice } from '@/lib/pricing'

const en = (a: string) => a
const te = (_: string, b: string) => b
const rice = { unit: 'kg', price_tier_1_qty: 5, price_tier_1_price: 80, price_tier_2_qty: 20, price_tier_2_price: 75, price_tier_3_price: 70 }

describe('buyMoreTiers', () => {
  it('lists each quantity when buying more is cheaper', () => {
    expect(buyMoreTiers(rice, 'kg', en)).toEqual([
      { label: 'Up to 5 kg', price: 80 },
      { label: 'Up to 20 kg', price: 75 },
      { label: 'Above 20 kg', price: 70 },
    ])
  })
  it('is empty when every quantity costs the same', () => {
    expect(buyMoreTiers({ ...rice, price_tier_2_price: 80, price_tier_3_price: 80 }, 'kg', en)).toEqual([])
  })
  it('still shows when only the bulk price differs', () => {
    expect(buyMoreTiers({ ...rice, price_tier_2_price: 80 }, 'kg', en)).toEqual([
      { label: 'Up to 20 kg', price: 80 },
      { label: 'Above 20 kg', price: 70 },
    ])
  })
  it('says exactly what the cart charges, for every mix of prices', () => {
    for (const p2 of [null, 80, 75]) for (const p3 of [null, 80, 75, 70]) for (const q2 of [null, 3, 20]) for (const q1 of [null, 5]) {
      const row = { unit: 'kg', price_tier_1_qty: q1, price_tier_1_price: 80, price_tier_2_qty: q2, price_tier_2_price: p2, price_tier_3_price: p3 }
      const lines = buyMoreTiers(row, 'kg', en)
      for (const qty of [1, 3, 4, 5, 5.5, 19, 20, 20.5, 21, 100]) {
        const shown = lines.find((l) => {
          const n = Number(l.label.match(/[\d.]+/)![0])
          return l.label.startsWith('Up to') ? qty <= n : qty > n
        })
        const charged = getTierPrice(qty, { pricePerKg: 80, priceTier1Qty: q1, priceTier1Price: 80, priceTier2Qty: q2, priceTier2Price: p2, priceTier3Price: p3 })
        expect(shown?.price ?? 80, JSON.stringify({ row, qty })).toBe(charged)
      }
    }
  })
  it('is empty with one price or none', () => {
    expect(buyMoreTiers({ unit: 'kg', price_tier_1_price: 80 }, 'kg', en)).toEqual([])
    expect(buyMoreTiers({ unit: 'kg' }, 'kg', en)).toEqual([])
  })
  it('puts the Telugu "up to" after the amount', () => {
    expect(buyMoreTiers(rice, 'కేజీ', te)[0].label).toBe('5 కేజీ వరకు')
    expect(buyMoreTiers(rice, 'కేజీ', te)[2].label).toBe('20 కేజీ పైన')
  })
  it('keeps the pack lines, and hides them when packs cost the same', () => {
    const pack = { unit: 'kg', retail_pack_size: 0.25, retail_pack_price: 25, retail_pack_tiers: [{ min_packs: 4, price: 22 }] }
    expect(buyMoreTiers(pack, 'kg', en).map((t) => t.price)).toEqual([25, 22])
    expect(buyMoreTiers({ ...pack, retail_pack_tiers: [{ min_packs: 4, price: 25 }] }, 'kg', en)).toEqual([])
  })
})
