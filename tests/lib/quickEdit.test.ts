import { describe, it, expect } from 'vitest'
import { isBigPriceChange, latestHarvests, olderHarvests, planQuickEdit, previewRow, quickEditRow, type QuickEditHarvest, type QuickEditListing } from '@/lib/quickEdit'

// Quick edit (2026-12-10): many prices + stocks saved at once. These rules
// must match the produce Edit form, or a bulk save could put a listing into a
// state the form would have refused.

const loose: QuickEditListing = { id: 'l1', name: 'Tomato', unit: 'kg', status: 'available', sale_mode: 'retail', price_tier_1_price: 40, stock_qty: 10 }
const harvestOf = (id: string, at: string, stock: number | null, paused = false): QuickEditHarvest =>
  ({ id, produce_listing_id: 'l1', harvested_at: at, stock_qty: stock, paused })

describe('quickEditRow', () => {
  // USE: the screen must show the stock buyers see — the harvest's, not the
  // listing's never-decremented number (project_soldout_harvest_authority).
  it('reads stock from the newest active harvest', () => {
    const latest = latestHarvests([harvestOf('h1', '2026-12-01', 5), harvestOf('h2', '2026-12-05', 8), harvestOf('h3', '2026-12-09', 99, true)])
    const row = quickEditRow(loose, latest.get('l1'))
    expect(row.stock).toBe(8)
    expect(row.harvestId).toBe('h2')
  })

  // USE: a pack produce is priced per pack; showing ₹/kg would make the seller type the wrong number.
  it('shows the pack price for a pack produce', () => {
    const row = quickEditRow({ ...loose, retail_pack_size: 0.25, retail_pack_price: 25 }, null)
    expect(row.price).toBe(25)
    expect(row.packLabel).toBe('250 g')
    expect(row.stock).toBe(10)
  })
})

describe('planQuickEdit', () => {
  // USE: an empty box is "no change", never ₹0 / 0 stock (client rule).
  it('treats blanks as no change', () => {
    expect(planQuickEdit(loose, null, { id: 'l1', price: '', stock: '  ' })).toEqual({ ok: true, unchanged: true })
    expect(planQuickEdit(loose, null, { id: 'l1', price: '40', stock: '10' })).toEqual({ ok: true, unchanged: true })
  })

  // USE: a loose produce's price is price_tier_1_price.
  it('sets the per-unit price of a loose produce', () => {
    const p = planQuickEdit(loose, null, { id: 'l1', price: '45' })
    expect(p).toMatchObject({ ok: true, listing: { price_tier_1_price: 45 }, harvest: null })
  })

  // USE: a buy-more price must stay below the base, or buyers pay more for buying more.
  it('refuses a price at or under a buy-more price', () => {
    const p = planQuickEdit({ ...loose, price_tier_3_price: 35 }, null, { id: 'l1', price: '30' })
    expect(p.ok).toBe(false)
  })

  // USE: a pack price change re-derives the per-unit columns, like the form.
  it('derives the per-unit columns from a new pack price', () => {
    const p = planQuickEdit({ ...loose, retail_pack_size: 0.25, retail_pack_price: 25, retail_pack_tiers: [] }, null, { id: 'l1', price: '30' })
    expect(p).toMatchObject({ ok: true, listing: { retail_pack_price: 30, price_tier_1_price: 120, sale_step: 0.25 } })
  })

  // USE: the user chose "latest harvest" — stock goes there, not a new harvest.
  it('writes stock to the newest active harvest', () => {
    const p = planQuickEdit(loose, harvestOf('h2', '2026-12-05', 8), { id: 'l1', stock: '15.5' })
    expect(p).toMatchObject({ ok: true, listing: {}, harvest: { id: 'h2', stock_qty: 15.5 }, harvestGuard: 8, clearOlder: [] })
  })

  // USE: no harvest → the produce's own stock, with the Edit form's sold-out sync.
  it('marks a produce with no harvest sold out at 0 and back on above 0', () => {
    expect(planQuickEdit(loose, null, { id: 'l1', stock: '0' })).toMatchObject({ ok: true, listing: { stock_qty: 0, status: 'sold_out' } })
    expect(planQuickEdit({ ...loose, status: 'sold_out', stock_qty: 0 }, null, { id: 'l1', stock: '3' })).toMatchObject({ ok: true, listing: { stock_qty: 3, status: 'available' } })
  })

  // USE: bad numbers are refused per row instead of saved.
  it('refuses negative, non-numeric and fractional piece stock', () => {
    expect(planQuickEdit(loose, null, { id: 'l1', stock: '-1' }).ok).toBe(false)
    expect(planQuickEdit(loose, null, { id: 'l1', price: 'abc' }).ok).toBe(false)
    expect(planQuickEdit({ ...loose, unit: 'piece' }, null, { id: 'l1', stock: '2.5' }).ok).toBe(false)
  })

  // USE: Both = wholesale must stay cheaper than retail (rule from 2026-11-05).
  it('keeps the Both rule', () => {
    const both: QuickEditListing = { ...loose, sale_mode: 'both', wholesale_price: 30, wholesale_min_qty: 50 }
    expect(planQuickEdit(both, null, { id: 'l1', wholesalePrice: '45' }).ok).toBe(false)
    expect(planQuickEdit(both, null, { id: 'l1', wholesalePrice: '35' })).toMatchObject({ ok: true, listing: { wholesale_price: 35, wholesale_min_qty: 50, sale_mode: 'both' } })
  })

  // USE: a retail-only produce has no wholesale price to set, and vice versa.
  it('refuses a price for a mode the produce does not sell', () => {
    expect(planQuickEdit(loose, null, { id: 'l1', wholesalePrice: '30' }).ok).toBe(false)
    expect(planQuickEdit({ ...loose, sale_mode: 'wholesale', wholesale_price: 30, wholesale_min_qty: 50 }, null, { id: 'l1', price: '30' }).ok).toBe(false)
  })

  // USE: a wholesale pack price stays a pack price; ₹/unit is derived.
  it('updates a wholesale pack price', () => {
    const w: QuickEditListing = { ...loose, sale_mode: 'wholesale', wholesale_pack_size: 25, wholesale_pack_price: 1000, wholesale_price: 40, wholesale_min_qty: 25 }
    expect(planQuickEdit(w, null, { id: 'l1', wholesalePrice: '1100' })).toMatchObject({ ok: true, listing: { wholesale_pack_price: 1100, wholesale_price: 44, wholesale_min_qty: 25 } })
  })
})

describe('isBigPriceChange', () => {
  // USE: ₹40 → ₹400 is a typing mistake far more often than a real price.
  it('flags changes over 50%', () => {
    expect(isBigPriceChange(40, '400')).toBe(true)
    expect(isBigPriceChange(40, '15')).toBe(true)
    expect(isBigPriceChange(40, '55')).toBe(false)
    expect(isBigPriceChange(null, '55')).toBe(false)
  })
})

describe('priceBasis', () => {
  // USE: an own sheet's ₹/kg must become the pack price for a pack produce (₹440/kg → ₹220 per 500 g).
  it('converts a per-kg price to the pack price', () => {
    const pack: QuickEditListing = { ...loose, retail_pack_size: 0.5, retail_pack_price: 200, retail_pack_tiers: [] }
    expect(planQuickEdit(pack, null, { id: 'l1', price: '440', priceBasis: 'unit' })).toMatchObject({ ok: true, listing: { retail_pack_price: 220 } })
    expect(planQuickEdit(pack, null, { id: 'l1', price: '440', priceBasis: 'pack' })).toMatchObject({ ok: true, listing: { retail_pack_price: 440 } })
    // A loose produce is per kg either way.
    expect(planQuickEdit(loose, null, { id: 'l1', price: '44', priceBasis: 'unit' })).toMatchObject({ ok: true, listing: { price_tier_1_price: 44 } })
  })
})

// Audit fixes (2026-12-11).
describe('planQuickEdit — audit fixes', () => {
  const base = { id: 'l1', name: 'T', unit: 'kg', status: 'available', sale_mode: 'retail', price_tier_1_price: 40, stock_qty: 10 }

  // USE: a tiny price can never round down to ₹0.
  it('refuses a price that rounds to 0', () => {
    expect(planQuickEdit(base, null, { id: 'l1', price: 0.001 }).ok).toBe(false)
    expect(planQuickEdit(base, null, { id: 'l1', price: '0.004' }).ok).toBe(false)
    expect(planQuickEdit(base, null, { id: 'l1', price: '0.005' })).toMatchObject({ ok: true, listing: { price_tier_1_price: 0.01 } })
  })

  // USE: only numbers or numeric text are values; a list / object / true is refused.
  it('refuses non-number values', () => {
    for (const v of [[55], { a: 1 }, true]) {
      expect(planQuickEdit(base, null, { id: 'l1', price: v }).ok).toBe(false)
      expect(planQuickEdit(base, null, { id: 'l1', stock: v }).ok).toBe(false)
    }
  })

  // USE: what the seller saw ≠ saved now → refused with the current value.
  it('refuses a field that moved since the seller saw it', () => {
    const p = planQuickEdit({ ...base, price_tier_1_price: 42 }, null, { id: 'l1', price: 50, expected: { price: 40 } })
    expect(p).toMatchObject({ ok: false })
    if (!p.ok) expect(p.error.en).toContain('now ₹42')
  })

  // USE: unchanged since seen → saved, with compare-and-set values for the write.
  it('passes guards for the write', () => {
    expect(planQuickEdit(base, null, { id: 'l1', price: 50, stock: 3, expected: { price: 40, stock: 10 } }))
      .toMatchObject({ ok: true, guard: { price_tier_1_price: 40, stock_qty: 10 } })
  })
})

describe('older harvests', () => {
  const hs = [
    { id: 'a', produce_listing_id: 'l1', harvested_at: '2026-12-01', stock_qty: 3, paused: false },
    { id: 'b', produce_listing_id: 'l1', harvested_at: '2026-12-08', stock_qty: 20, paused: false },
    { id: 'c', produce_listing_id: 'l1', harvested_at: '2026-11-20', stock_qty: 0, paused: false },
    { id: 'd', produce_listing_id: 'l1', harvested_at: '2026-11-10', stock_qty: 9, paused: true },
  ]
  const latest = latestHarvests(hs)
  const older = olderHarvests(hs, latest)
  const l = { id: 'l1', name: 'P', unit: 'kg', status: 'available', sale_mode: 'retail', price_tier_1_price: 100 }

  // USE: only unpaused older harvests that still hold stock count.
  it('lists older harvests with stock, not paused or empty ones', () => {
    expect(older.get('l1')?.map((h) => h.id)).toEqual(['a'])
    expect(quickEditRow(l, latest.get('l1'), older.get('l1'))).toMatchObject({ stock: 20, olderStock: 3, olderCount: 1 })
  })

  // USE: clearOlder plans a 0 for each, guarded by its current stock.
  it('plans clearing older harvests', () => {
    const p = planQuickEdit(l, latest.get('l1'), { id: 'l1', stock: 15, clearOlder: true }, older.get('l1'))
    expect(p).toMatchObject({ ok: true, harvest: { id: 'b', stock_qty: 15 }, clearOlder: [{ id: 'a', stock_qty: 3 }] })
    if (p.ok && !p.unchanged) expect(previewRow(l, latest.get('l1'), p, older.get('l1')).olderStock).toBe(0)
  })

  // USE: the tick alone (same stock) is still a change.
  it('clearOlder alone is a change', () => {
    expect(planQuickEdit(l, latest.get('l1'), { id: 'l1', clearOlder: true }, older.get('l1'))).toMatchObject({ ok: true, clearOlder: [{ id: 'a' }] })
  })
})
