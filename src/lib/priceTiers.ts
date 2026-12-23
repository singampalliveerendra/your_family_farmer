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
    if (item.price_tier_1_price != null) {
      const upTo = `${formatQty(item.price_tier_1_qty ?? 1)} ${unitLabel}`
      // Telugu puts "up to" after the amount: "5 కేజీ వరకు".
      lines.push({ label: L(`Up to ${upTo}`, `${upTo} వరకు`), price: item.price_tier_1_price })
    }
    if (item.price_tier_2_qty != null && item.price_tier_2_price != null) {
      lines.push({ label: `${formatQty(item.price_tier_2_qty)}+ ${unitLabel}`, price: item.price_tier_2_price })
    }
    if (item.price_tier_3_price != null) {
      lines.push({ label: L('Bulk', 'బల్క్'), price: item.price_tier_3_price })
    }
  }
  return lines.some((t) => Number(t.price) !== Number(lines[0].price)) ? lines : []
}
