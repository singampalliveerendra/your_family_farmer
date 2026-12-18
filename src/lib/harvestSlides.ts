import { freshnessLeftDays, isPickedTodayOrYesterday } from '@/lib/harvest'

/* ── The photo slider at the top of the buyer home (2026-12-18) ──
 *
 * Replaces the text list in the "Fresh Harvests near you" box with 4–5 big
 * photos the farmers uploaded, sliding by themselves and by finger.
 *
 *   • Harvests picked today or yesterday, from farmers LOCAL to the buyer
 *     (inside the farmer's delivery radius), still fresh and with stock →
 *     "Fresh Harvests near you".
 *   • None of those → "Most Bought": the produce that reaches this buyer and
 *     has sold the most.
 *   • Nothing either way → no slider (same as the old box, which hid itself).
 *
 * Pure: the home page already holds the feed (wholesale-only produce and hidden
 * sellers are dropped by /api/produce), every harvest, and each produce's reach
 * for this buyer, so nothing is fetched here.
 */

export const MAX_HARVEST_SLIDES = 5

export type SlideReach = 'unknown' | 'local' | 'transport' | 'out_of_range'

export type SlideHarvest = {
  id: string
  harvested_at: string
  shelf_life_days: number | null
  stock_qty: number | null
}

export type SlideListing = {
  id: string
  name: string
  emoji?: string | null
  image_url?: string | null
  image_urls?: string[] | null
  price_tier_1_price?: number | null
  unit?: string | null
  status?: string | null
  stock_qty?: number | null
  shelf_life_days?: number | null
  purchase_count?: number | null
  translations?: unknown
  farmer?: { name?: string | null; village?: string | null } | null
}

export type HarvestSlide<T extends SlideListing = SlideListing> = {
  key: string
  item: T
  /** The pick the + button adds. Null: no live pick, so + opens the product. */
  harvestId: string | null
  harvestedAt: string | null
  /** That pick's own row (stock caps the cart), when there is one. */
  harvest: SlideHarvest | null
  /** The farmer's first photo; null → the emoji card. */
  image: string | null
}

export type HarvestSlides<T extends SlideListing = SlideListing> = {
  mode: 'fresh' | 'most_bought' | 'none'
  slides: HarvestSlide<T>[]
}

export function firstPhoto(item: SlideListing): string | null {
  const fromList = Array.isArray(item.image_urls) ? item.image_urls.find((u) => typeof u === 'string' && u.trim()) : null
  return fromList || (item.image_url && item.image_url.trim()) || null
}

// null stock = the farmer doesn't track quantity, which is not zero.
const hasStock = (stock: number | null | undefined) => stock == null || stock > 0

function freshPicksOf(item: SlideListing, picks: SlideHarvest[]): SlideHarvest[] {
  return picks.filter((h) => {
    if (!hasStock(h.stock_qty) || !isPickedTodayOrYesterday(h.harvested_at)) return false
    const left = freshnessLeftDays(h.harvested_at, h.shelf_life_days ?? item.shelf_life_days ?? null)
    return left == null || left >= 0
  })
}

const newestFirst = (a: SlideHarvest, b: SlideHarvest) =>
  new Date(b.harvested_at).getTime() - new Date(a.harvested_at).getTime()

export function pickHarvestSlides<T extends SlideListing>(opts: {
  items: T[]
  harvestsByListing: Record<string, SlideHarvest[] | undefined>
  reachOf: (item: T) => SlideReach
  max?: number
}): HarvestSlides<T> {
  const max = opts.max ?? MAX_HARVEST_SLIDES
  const picksOf = (item: T) => [...(opts.harvestsByListing[item.id] ?? [])].sort(newestFirst)

  // 1. Fresh near you. No location yet ('unknown') counts as near, as the old
  //    box did — the buyer has not told us where they are.
  const fresh: HarvestSlide<T>[] = []
  for (const item of opts.items) {
    const reach = opts.reachOf(item)
    if (reach !== 'local' && reach !== 'unknown') continue
    const pick = freshPicksOf(item, picksOf(item))[0]
    // One slide per produce: the same crop twice reads as two products.
    if (pick) fresh.push({ key: pick.id, item, harvestId: pick.id, harvestedAt: pick.harvested_at, harvest: pick, image: firstPhoto(item) })
  }
  if (fresh.length) {
    fresh.sort((a, b) => new Date(b.harvestedAt!).getTime() - new Date(a.harvestedAt!).getTime())
    return { mode: 'fresh', slides: fresh.slice(0, max) }
  }

  // 2. Most bought, among produce that reaches this buyer and can be bought.
  //    A produce with logged picks is buyable through its newest pick with stock
  //    (the listing's own stock is not decremented by harvest orders); one
  //    without picks goes by the listing.
  const bought: { slide: HarvestSlide<T>; count: number }[] = []
  for (const item of opts.items) {
    if (opts.reachOf(item) === 'out_of_range') continue
    const count = Number(item.purchase_count) || 0
    if (count <= 0) continue // "Most bought" must mean bought
    const picks = picksOf(item)
    const live = picks.find((h) => hasStock(h.stock_qty))
    if (picks.length && !live) continue
    if (!picks.length && (item.status === 'sold_out' || !hasStock(item.stock_qty))) continue
    bought.push({
      count,
      slide: {
        key: live?.id ?? item.id,
        item,
        harvestId: live?.id ?? null,
        harvestedAt: live?.harvested_at ?? null,
        harvest: live ?? null,
        image: firstPhoto(item),
      },
    })
  }
  if (bought.length) {
    // Most sold first; on a tie, the one with a photo.
    bought.sort((a, b) => b.count - a.count || Number(!!b.slide.image) - Number(!!a.slide.image))
    return { mode: 'most_bought', slides: bought.slice(0, max).map((b) => b.slide) }
  }

  return { mode: 'none', slides: [] }
}
