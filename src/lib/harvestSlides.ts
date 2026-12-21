import { freshnessLeftDays, harvestAgeDays, isPickedTodayOrYesterday } from '@/lib/harvest'

/* ── The photo slider at the top of the buyer home (2026-12-18) ──
 *
 * Replaces the text list in the "Fresh Harvests near you" box with 4–5 big
 * photos the farmers uploaded, sliding by themselves and by finger.
 *
 *   • Harvests picked today or yesterday, from farmers LOCAL to the buyer
 *     (inside the farmer's delivery radius), still fresh and with stock →
 *     "Fresh Harvests near you".
 *   • Then "Most Bought": the produce that reaches this buyer and has sold
 *     the most.
 *   • Then any other produce that reaches the buyer, so there are always up to
 *     5 photos to slide through (one photo cannot slide).
 *   • Nothing that reaches the buyer → no slider (as the old box hid itself).
 *
 * The buyer's Fresh from farms / Remote / Both switch picks the view
 * (owner, 2026-12-21):
 *   • 'local' (Fresh from farms): fresh picks by local farmers, then the newest
 *     other local picks ("Harvests near you"). Only when no local farmer has
 *     anything does it fall back to the order above.
 *   • 'far' (Remote): produce from far-away farms that can be sent to the buyer,
 *     newest first ("From farms far away"); none → the order above.
 *   • 'all' (Both): the order above, unchanged.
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
  farmer?: { name?: string | null; village?: string | null; slug?: string | null } | null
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
  /** Why it is on the slider — shown as a small label on the slide. */
  kind: SlideKind
}

/** fresh = picked today/yesterday nearby; most_bought = sold the most; more =
 *  other produce that reaches the buyer, to fill the slider. */
export type SlideKind = 'fresh' | 'near' | 'far' | 'most_bought' | 'more'

/** Which slides the Fresh from farms / Remote / Both switch asks for. */
export type SlideView = 'local' | 'far' | 'all'

export type HarvestSlides<T extends SlideListing = SlideListing> = {
  /** The first slide's kind (it names the box), or 'none' = no slider. */
  mode: SlideKind | 'none'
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

/** True when at least one slide is a pick made TODAY (by calendar date, like
 *  the clock) — the only time the banner may say "Harvested today". */
export function anyPickedToday(slides: HarvestSlides<SlideListing>['slides']): boolean {
  return slides.some((sl) => {
    if (!sl.harvestedAt) return false
    const t = new Date(sl.harvestedAt).getTime()
    return !isNaN(t) && t <= Date.now() && harvestAgeDays(sl.harvestedAt) === 0
  })
}

export function pickHarvestSlides<T extends SlideListing>(opts: {
  items: T[]
  harvestsByListing: Record<string, SlideHarvest[] | undefined>
  reachOf: (item: T) => SlideReach
  max?: number
  /** The buyer's location switch. Absent = 'all' (Both). */
  view?: SlideView
}): HarvestSlides<T> {
  const max = opts.max ?? MAX_HARVEST_SLIDES
  const picksOf = (item: T) => [...(opts.harvestsByListing[item.id] ?? [])].sort(newestFirst)
  const isNear = (item: T) => { const r = opts.reachOf(item); return r === 'local' || r === 'unknown' }

  // 1. Fresh near you. No location yet ('unknown') counts as near, as the old
  //    box did — the buyer has not told us where they are.
  const fresh: HarvestSlide<T>[] = []
  for (const item of opts.items) {
    if (!isNear(item)) continue
    const pick = freshPicksOf(item, picksOf(item))[0]
    // One slide per produce: the same crop twice reads as two products.
    if (pick) fresh.push({ key: pick.id, item, harvestId: pick.id, harvestedAt: pick.harvested_at, harvest: pick, image: firstPhoto(item), kind: 'fresh' })
  }
  fresh.sort((a, b) => new Date(b.harvestedAt!).getTime() - new Date(a.harvestedAt!).getTime())

  // Everything the buyer could buy, once. A produce with logged picks is
  // buyable through its newest pick with stock (the listing's own stock is not
  // decremented by harvest orders); one without picks goes by the listing.
  const buyable: { slide: Omit<HarvestSlide<T>, 'kind'>; count: number; newest: number }[] = []
  for (const item of opts.items) {
    if (opts.reachOf(item) === 'out_of_range') continue
    const picks = picksOf(item)
    const live = picks.find((h) => hasStock(h.stock_qty))
    if (picks.length && !live) continue
    if (!picks.length && (item.status === 'sold_out' || !hasStock(item.stock_qty))) continue
    buyable.push({
      count: Number(item.purchase_count) || 0,
      newest: live ? new Date(live.harvested_at).getTime() : 0,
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
  const photoFirst = (a: { slide: { image: string | null } }, b: { slide: { image: string | null } }) =>
    Number(!!b.slide.image) - Number(!!a.slide.image)
  const newestThenPhoto = (a: (typeof buyable)[number], b: (typeof buyable)[number]) => b.newest - a.newest || photoFirst(a, b)

  // Fresh from farms: fresh local picks, then the newest other local ones.
  if (opts.view === 'local') {
    const slides: HarvestSlide<T>[] = fresh.slice(0, max)
    const used = new Set(slides.map((sl) => sl.item.id))
    for (const b of buyable.filter((b) => isNear(b.slide.item) && !used.has(b.slide.item.id)).sort(newestThenPhoto)) {
      if (slides.length >= max) break
      slides.push({ ...b.slide, kind: 'near' })
    }
    if (slides.length) return { mode: slides[0].kind, slides }
  }

  // Remote: far-away farms that can send to the buyer, newest first.
  if (opts.view === 'far') {
    const slides: HarvestSlide<T>[] = buyable
      .filter((b) => opts.reachOf(b.slide.item) === 'transport')
      .sort(newestThenPhoto)
      .slice(0, max)
      .map((b) => ({ ...b.slide, kind: 'far' as const }))
    if (slides.length) return { mode: 'far', slides }
  }

  // Both (and the fallback when a view has nothing): one photo cannot slide
  // (owner, 2026-12-18), so the slider is filled up to `max` — fresh first,
  // then most bought, then other produce that reaches the buyer. Each produce
  // appears once.
  const slides: HarvestSlide<T>[] = fresh.slice(0, max)
  const used = new Set(slides.map((sl) => sl.item.id))

  // 2. Most bought — "most bought" must mean bought, so a count of 0 waits.
  //    Most sold first; on a tie, the one with a photo.
  const bought = buyable.filter((b) => b.count > 0 && !used.has(b.slide.item.id)).sort((a, b) => b.count - a.count || photoFirst(a, b))
  for (const b of bought) {
    if (slides.length >= max) break
    slides.push({ ...b.slide, kind: 'most_bought' })
    used.add(b.slide.item.id)
  }

  // 3. More produce that reaches the buyer: photos first, newest pick first.
  const more = buyable.filter((b) => !used.has(b.slide.item.id)).sort((a, b) => photoFirst(a, b) || b.newest - a.newest)
  for (const b of more) {
    if (slides.length >= max) break
    slides.push({ ...b.slide, kind: 'more' })
  }

  return { mode: slides[0]?.kind ?? 'none', slides }
}
