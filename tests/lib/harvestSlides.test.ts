import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { pickHarvestSlides, firstPhoto, anyPickedToday, type SlideListing, type SlideHarvest, type SlideReach, type SlideView } from '@/lib/harvestSlides'

// The photo slider on the buyer home (2026-12-18): which 4–5 photos it shows.

const NOW = new Date('2026-12-18T12:00:00+05:30')
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString()

const item = (id: string, over: Partial<SlideListing> = {}): SlideListing => ({
  id, name: id, emoji: '🥭', image_url: `https://img/${id}.jpg`, price_tier_1_price: 80, unit: 'kg',
  status: 'available', stock_qty: 10, purchase_count: 0, farmer: { name: 'Kapil', village: 'Tadepalligudem' }, ...over,
})
const pick = (id: string, h: number, over: Partial<SlideHarvest> = {}): SlideHarvest => ({
  id, harvested_at: hoursAgo(h), shelf_life_days: null, stock_qty: 5, ...over,
})
const run = (items: SlideListing[], harvests: Record<string, SlideHarvest[]>, reach: Record<string, SlideReach> = {}) =>
  pickHarvestSlides({ items, harvestsByListing: harvests, reachOf: (i) => reach[i.id] ?? 'local' })

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
afterEach(() => { vi.useRealTimers() })

describe('Fresh Harvests near you', () => {
  it('shows picks from today/yesterday by LOCAL farmers, newest first, one per produce', () => {
    const r = run(
      [item('mango'), item('banana'), item('far')],
      { mango: [pick('m1', 20), pick('m2', 3)], banana: [pick('b1', 10)], far: [pick('f1', 1)] },
      { far: 'transport' },
    )
    expect(r.mode).toBe('fresh')
    expect(r.slides.filter((s) => s.kind === 'fresh').map((s) => s.harvestId)).toEqual(['m2', 'b1'])
    expect(r.slides[0].image).toBe('https://img/mango.jpg')
    // 'far' is not near, so it is not "fresh near you" — it fills a slot after.
    expect(r.slides.find((s) => s.item.id === 'far')?.kind).toBe('more')
  })
  it('no location yet counts as near (as the old box did)', () => {
    expect(run([item('mango')], { mango: [pick('m1', 2)] }, { mango: 'unknown' }).mode).toBe('fresh')
  })
  it('skips picks older than yesterday and sold-out picks', () => {
    const r = run(
      [item('old'), item('gone')],
      { old: [pick('o1', 72)], gone: [pick('g1', 2, { stock_qty: 0 })] },
    )
    expect(r.slides.some((s) => s.kind === 'fresh')).toBe(false)
  })
  it('a pick picked yesterday with a 1-day shelf life is still "use today", so it shows', () => {
    expect(run([item('leafy')], { leafy: [pick('l1', 30, { shelf_life_days: 1 })] }).mode).toBe('fresh')
  })
  it('never more than 5 slides', () => {
    const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => item(id))
    const harvests = Object.fromEntries(items.map((i, n) => [i.id, [pick(`${i.id}1`, n + 1)]]))
    expect(run(items, harvests).slides).toHaveLength(5)
  })
})

describe('Most Bought (no fresh harvest near the buyer)', () => {
  it('most sold first; only produce that reaches the buyer and is in stock', () => {
    const r = run(
      [
        item('rice', { purchase_count: 40 }),
        item('dal', { purchase_count: 90 }),
        item('outside', { purchase_count: 500 }),
        item('soldout', { purchase_count: 300, status: 'sold_out', stock_qty: 0 }),
        item('neverSold', { purchase_count: 0 }),
      ],
      { rice: [pick('r1', 24 * 10)] },
      { outside: 'out_of_range', rice: 'transport' },
    )
    expect(r.mode).toBe('most_bought')
    expect(r.slides.filter((s) => s.kind === 'most_bought').map((s) => s.item.id)).toEqual(['dal', 'rice'])
    // Never offered: out of range, sold out. Never sold: fills in as 'more'.
    expect(r.slides.map((s) => s.item.id)).toEqual(['dal', 'rice', 'neverSold'])
    expect(r.slides[2].kind).toBe('more')
    // A produce with a live pick adds that pick; one without opens the product.
    expect(r.slides.find((s) => s.item.id === 'rice')?.harvestId).toBe('r1')
    expect(r.slides.find((s) => s.item.id === 'dal')?.harvestId).toBeNull()
  })
  it('a produce whose every pick is spent is not offered', () => {
    const r = run([item('x', { purchase_count: 9 })], { x: [pick('x1', 200, { stock_qty: 0 })] })
    expect(r.mode).toBe('none')
  })
  it('on equal sales, the one with a photo comes first', () => {
    const r = run([item('nophoto', { purchase_count: 5, image_url: null }), item('photo', { purchase_count: 5 })], {})
    expect(r.slides.map((s) => s.item.id)).toEqual(['photo', 'nophoto'])
  })
  it('nothing that reaches the buyer → no slider', () => {
    expect(run([], {})).toEqual({ mode: 'none', slides: [] })
    expect(run([item('x')], {}, { x: 'out_of_range' })).toEqual({ mode: 'none', slides: [] })
  })
})

describe('firstPhoto', () => {
  it('prefers the gallery, then the single photo, else null', () => {
    expect(firstPhoto(item('a', { image_urls: ['', 'https://g/1.jpg'] }))).toBe('https://g/1.jpg')
    expect(firstPhoto(item('a', { image_urls: [] }))).toBe('https://img/a.jpg')
    expect(firstPhoto(item('a', { image_url: null, image_urls: null }))).toBeNull()
  })
})

describe('the + button gets the pick’s own stock', () => {
  it('each slide with a pick carries that harvest row, so the cart is capped by it', () => {
    const r = run([item('mango')], { mango: [pick('m1', 2, { stock_qty: 7 })] })
    expect(r.slides[0].harvest).toMatchObject({ id: 'm1', stock_qty: 7 })
  })
})

describe('one photo cannot slide: the slider is filled up to 5', () => {
  it('1 fresh pick + 1 most bought + other produce that reaches the buyer, photos first', () => {
    const r = run(
      [
        item('fresh1'),
        item('popular', { purchase_count: 12 }),
        item('noPhoto', { image_url: null }),
        item('older', {}),
        item('newer', {}),
        item('cantReach', {}),
        item('extra', {}),
      ],
      {
        fresh1: [pick('f1', 2)],
        older: [pick('o1', 24 * 20)],
        newer: [pick('n1', 24 * 5)],
      },
      { cantReach: 'out_of_range' },
    )
    expect(r.mode).toBe('fresh')
    expect(r.slides).toHaveLength(5)
    expect(r.slides.map((s) => [s.item.id, s.kind])).toEqual([
      ['fresh1', 'fresh'],
      ['popular', 'most_bought'],
      ['newer', 'more'],
      ['older', 'more'],
      ['extra', 'more'],
    ])
  })
  it('no fresh and no sales: still fills with produce that reaches the buyer', () => {
    const r = run([item('a'), item('b'), item('c')], {})
    expect(r.mode).toBe('more')
    expect(r.slides).toHaveLength(3)
  })
})

// Owner, 2026-12-21: the Fresh from farms / Remote / Both switch drives the slider.
const runView = (view: SlideView, items: SlideListing[], harvests: Record<string, SlideHarvest[]>, reach: Record<string, SlideReach> = {}) =>
  pickHarvestSlides({ items, harvestsByListing: harvests, reachOf: (i) => reach[i.id] ?? 'local', view })

describe('Fresh from farms (view: local)', () => {
  it('only local produce: fresh picks first, then the newest other local picks; never far-away or best-sellers from afar', () => {
    const r = runView('local',
      [item('mango'), item('rice'), item('dal'), item('far', { purchase_count: 99 })],
      { mango: [pick('m1', 3)], rice: [pick('r1', 24 * 5)], dal: [pick('d1', 24 * 3)], far: [pick('f1', 1)] },
      { far: 'transport' },
    )
    expect(r.mode).toBe('fresh')
    expect(r.slides.map((s) => [s.harvestId, s.kind])).toEqual([['m1', 'fresh'], ['d1', 'near'], ['r1', 'near']])
  })
  it('nothing fresh in 2 days: the newest local picks, titled "near you"', () => {
    const r = runView('local', [item('rice'), item('dal')], { rice: [pick('r1', 24 * 5)], dal: [pick('d1', 24 * 3)] })
    expect(r.mode).toBe('near')
    expect(r.slides.map((s) => s.harvestId)).toEqual(['d1', 'r1'])
  })
  it('no local farmer has anything: falls back to the Both order, so the slider is not empty', () => {
    const r = runView('local', [item('far', { purchase_count: 3 })], { far: [pick('f1', 1)] }, { far: 'transport' })
    expect(r.mode).toBe('most_bought')
    expect(r.slides).toHaveLength(1)
  })
})

describe('Remote (view: far)', () => {
  it('far-away produce that can be sent, newest first; local and out-of-range left out', () => {
    const r = runView('far',
      [item('near'), item('f-old'), item('f-new'), item('nope')],
      { near: [pick('n1', 1)], 'f-old': [pick('fo', 24 * 4)], 'f-new': [pick('fn', 5)], nope: [pick('x', 1)] },
      { 'f-old': 'transport', 'f-new': 'transport', nope: 'out_of_range' },
    )
    expect(r.mode).toBe('far')
    expect(r.slides.map((s) => s.harvestId)).toEqual(['fn', 'fo'])
  })
  it('no far-away produce: falls back to the Both order', () => {
    expect(runView('far', [item('mango')], { mango: [pick('m1', 2)] }).mode).toBe('fresh')
  })
})

describe('Both (view: all) is the old behaviour', () => {
  it('same slides as with no view at all', () => {
    const items = [item('mango'), item('far', { purchase_count: 2 })]
    const h = { mango: [pick('m1', 2)], far: [pick('f1', 24 * 4)] }
    const reach: Record<string, SlideReach> = { far: 'transport' }
    expect(runView('all', items, h, reach)).toEqual(run(items, h, reach))
  })
})

describe('anyPickedToday (the banner\'s "Harvested today" pill)', () => {
  it('true only for a pick made today by calendar date', () => {
    const slide = (at: string | null) => ({ key: 'k', item: item('x'), harvestId: 'h', harvestedAt: at, harvest: null, image: null, kind: 'fresh' as const })
    expect(anyPickedToday([slide(hoursAgo(3))])).toBe(true)          // 09:00 today
    expect(anyPickedToday([slide(hoursAgo(20))])).toBe(false)        // yesterday
    expect(anyPickedToday([slide(null)])).toBe(false)
    expect(anyPickedToday([slide(new Date(NOW.getTime() + 3_600_000).toISOString())])).toBe(false) // future
    expect(anyPickedToday([])).toBe(false)
  })
})
