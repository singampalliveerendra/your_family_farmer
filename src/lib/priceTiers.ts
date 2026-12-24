import { formatQty } from './saleStep'
import { packPriceTag, packTierLines, type PackListing } from './packPricing'

type Tr = (en: string, te: string) => string

export type PriceTierLine = { label: string; price: number }

type TierFields = PackListing & {
  price_tier_1_qty?: number | null
  price_tier_1_price?: number | null
  price_tier_2_qty?: number | null
  price_tier_2_price?: number | null
  price_tier_3_price?: number | null
}

/* The "Buy more, save more" boxes on the product and harvest pages. Empty when
 * every quantity costs the same: many listings store one price in all three
 * tiers, and the box then promised a saving that wasn't there (2026-12-23). */
export function buyMoreTiers(item: TierFields, unitLabel: string, L: Tr): PriceTierLine[] {
  const lines: PriceTierLine[] = []
  if (packPriceTag(item)) {
    lines.push(...packTierLines(item, L))
  } else {
    // Worded from what the cart charges (getTierPrice): price 1 up to the first
    // quantity, price 2 up to the second, price 3 above it. Until 2026-12-24 the
    // second said "20+ kg", which is where price 3 starts.
    const upTo = (qty: number, price: number) => {
      const q = `${formatQty(qty)} ${unitLabel}`
      // Telugu puts "up to" after the amount: "5 కేజీ వరకు".
      lines.push({ label: L(`Up to ${q}`, `${q} వరకు`), price })
    }
    const above = (qty: number, price: number) => {
      const q = `${formatQty(qty)} ${unitLabel}`
      lines.push({ label: L(`Above ${q}`, `${q} పైన`), price })
    }
    const { price_tier_1_qty: q1, price_tier_1_price: p1, price_tier_2_qty: q2, price_tier_2_price: p2, price_tier_3_price: p3 } = item
    // No first quantity → the cart charges one price for every amount.
    if (q1 == null || p1 == null) return []
    const second = q2 != null && p2 != null ? p2 : null
    const last = p3 ?? second
    if (second != null && last != null && Number(q2) > Number(q1) && Number(second) !== Number(last)) {
      // Same price for the first two steps → one line for both.
      if (Number(p1) !== Number(second)) upTo(q1, p1)
      upTo(Number(q2), second)
      above(Number(q2), last)
    } else {
      upTo(q1, p1)
      if (last != null) above(q1, last)
    }
  }
  return lines.some((t) => Number(t.price) !== Number(lines[0].price)) ? lines : []
}
