/*
 * Quick edit (client card 2026-12-10, "Bulk update price & stock"): one screen
 * where a seller changes the price and stock of many produce at once. The
 * Excel upload (part 2) feeds the same rules, so both are checked exactly
 * like the produce Edit form:
 *   - Price = the retail price a buyer sees: one pack's price for a pack
 *     produce, else the price per unit (price_tier_1_price).
 *   - Wholesale price = one wholesale pack's price, else per unit.
 *   - Stock = the newest active harvest's stock (the harvest IS the product,
 *     see produceStatus.ts); a produce with no harvest keeps its own stock_qty.
 *   - A blank / missing value means "no change", never 0.
 * Pure: the server half is quickEditServer.ts.
 */
import { applyRetailPackColumns, normalizeTiers, packLabel, retailPackOf, MAX_PACK_PRICE } from '@/lib/packPricing'
import { bothPricesError, parseSaleMode, resolveWholesaleColumns, MAX_WHOLESALE_PRICE, type SaleMode } from '@/lib/wholesale'
import { roundQty, unitAllowsFractions } from '@/lib/saleStep'
import { MAX_HARVEST_QTY } from '@/lib/sellerWriteRules'

export type Msg = { en: string; te: string }

/** Columns the quick edit reads from produce_listings. */
export const QUICK_EDIT_LISTING_COLUMNS = [
  'id', 'farmer_id', 'name', 'unit', 'status', 'sale_mode', 'stock_qty',
  'price_tier_1_price', 'price_tier_2_price', 'price_tier_3_price',
  'retail_pack_size', 'retail_pack_price', 'retail_pack_tiers',
  'wholesale_price', 'wholesale_min_qty', 'wholesale_pack_size', 'wholesale_pack_price',
  'wholesale_transport_states', 'wholesale_transport_rates',
].join(', ')

export type QuickEditListing = Record<string, unknown> & { id: string; name?: string | null; unit?: string | null; status?: string | null }
export type QuickEditHarvest = { id: string; produce_listing_id: string; harvested_at: string | null; stock_qty: number | string | null; paused?: boolean | null }

/** One row of the quick-edit screen / the Excel sheet. */
export type QuickEditRow = {
  id: string
  name: string
  unit: string
  status: string
  saleMode: SaleMode
  /** "250 g" when the retail price is for a pack, else null (price per unit). */
  packLabel: string | null
  price: number | null
  /** "25 kg" when the wholesale price is for a pack, else null. */
  wholesalePackLabel: string | null
  wholesalePrice: number | null
  stock: number | null
  /** Where the stock lives: the newest active harvest, or the produce itself. */
  harvestId: string | null
}

const n = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const x = typeof v === 'number' ? v : Number(String(v).trim())
  return Number.isFinite(x) ? x : null
}
const round2 = (x: number) => Math.round(x * 100) / 100

/** The newest unpaused harvest of each produce. */
export function latestHarvests(harvests: readonly QuickEditHarvest[]): Map<string, QuickEditHarvest> {
  const out = new Map<string, QuickEditHarvest>()
  for (const h of harvests) {
    if (h.paused) continue
    const cur = out.get(h.produce_listing_id)
    if (!cur || String(h.harvested_at ?? '') > String(cur.harvested_at ?? '')) out.set(h.produce_listing_id, h)
  }
  return out
}

/** A saved produce (+ its newest harvest) as the screen shows it. */
export function quickEditRow(l: QuickEditListing, harvest: QuickEditHarvest | null | undefined): QuickEditRow {
  const unit = (l.unit as string | null) || 'kg'
  const saleMode = parseSaleMode(l.sale_mode)
  const pack = retailPackOf(l)
  const wPack = n(l.wholesale_pack_size)
  const wPackPrice = n(l.wholesale_pack_price)
  return {
    id: l.id,
    name: String(l.name ?? ''),
    unit,
    status: String(l.status ?? ''),
    saleMode,
    packLabel: pack ? packLabel(pack.size, unit) : null,
    price: saleMode === 'wholesale' ? null : pack ? pack.price : n(l.price_tier_1_price),
    wholesalePackLabel: saleMode !== 'retail' && wPack ? packLabel(wPack, unit) : null,
    wholesalePrice: saleMode === 'retail'
      ? null
      : wPack ? (wPackPrice ?? (n(l.wholesale_price) != null ? round2((n(l.wholesale_price) as number) * wPack) : null)) : n(l.wholesale_price),
    stock: harvest ? n(harvest.stock_qty) : n(l.stock_qty),
    harvestId: harvest ? harvest.id : null,
  }
}

/**
 * What the seller changed on one row. Absent / null / '' = no change.
 * `priceBasis: 'unit'` = the prices are per unit (₹/kg — a seller's own
 * sheet); for a produce sold in packs they become the pack price
 * (₹/kg × pack size). Default 'pack' = as the screen shows them.
 */
export type QuickEditChange = { id: string; price?: unknown; wholesalePrice?: unknown; stock?: unknown; priceBasis?: 'unit' | 'pack' }

export type QuickEditPlan =
  | { ok: true; unchanged: true }
  | {
      ok: true
      unchanged?: false
      /** Columns for produce_listings (may be empty when only a harvest changes). */
      listing: Record<string, unknown>
      /** The harvest stock to set, or null when the stock lives on the produce. */
      harvest: { id: string; stock_qty: number } | null
    }
  | { ok: false; error: Msg }

const fail = (en: string, te: string): QuickEditPlan => ({ ok: false, error: { en, te } })

/** True when the value means "leave it as it is". */
export const isBlank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '')

function parsePrice(v: unknown, max: number, what: Msg): number | Msg {
  const x = n(v)
  if (x === null || x <= 0) return { en: `${what.en} must be a number above 0.`, te: `${what.te} 0 కంటే ఎక్కువ సంఖ్య ఉండాలి.` }
  if (x > max) return { en: `${what.en} is too high.`, te: `${what.te} చాలా ఎక్కువగా ఉంది.` }
  return round2(x)
}

/**
 * Turn one row's change into the writes, with the Edit form's rules. `saved`
 * is the produce as stored (QUICK_EDIT_LISTING_COLUMNS), `harvest` its newest
 * active harvest.
 */
export function planQuickEdit(saved: QuickEditListing, harvest: QuickEditHarvest | null | undefined, change: QuickEditChange): QuickEditPlan {
  const unit = (saved.unit as string | null) || 'kg'
  const mode = parseSaleMode(saved.sale_mode)
  const current = quickEditRow(saved, harvest)
  const listing: Record<string, unknown> = {}
  let harvestWrite: { id: string; stock_qty: number } | null = null

  // ── Retail price ──
  if (!isBlank(change.price)) {
    if (mode === 'wholesale') return fail('This produce sells wholesale only. Change the wholesale price.', 'ఈ ఉత్పత్తి హోల్‌సేల్ మాత్రమే. హోల్‌సేల్ ధర మార్చండి.')
    const pack = retailPackOf(saved)
    const typed = parsePrice(change.price, MAX_PACK_PRICE, { en: 'Price', te: 'ధర' })
    if (typeof typed !== 'number') return { ok: false, error: typed }
    const p = pack && change.priceBasis === 'unit' ? round2(typed * pack.size) : typed
    if (p !== current.price) {
      if (pack) {
        // Same check as the form: the buy-more pack prices must stay lower.
        const payload: Record<string, unknown> = {
          retail_pack_size: pack.size,
          retail_pack_price: p,
          retail_pack_tiers: normalizeTiers(saved.retail_pack_tiers),
        }
        const err = applyRetailPackColumns(payload, unit)
        if (err) return { ok: false, error: { en: `${err.en} Change it in Edit produce.`, te: `${err.te} ఉత్పత్తిని సవరించు లో మార్చండి.` } }
        Object.assign(listing, payload)
      } else {
        for (const k of ['price_tier_2_price', 'price_tier_3_price'] as const) {
          const tier = n(saved[k])
          if (tier !== null && tier >= p) {
            return fail(
              `The buy-more price ₹${tier} must be lower than the new price. Change it in Edit produce.`,
              `ఎక్కువ కొంటే ధర ₹${tier} కొత్త ధర కంటే తక్కువగా ఉండాలి. ఉత్పత్తిని సవరించు లో మార్చండి.`,
            )
          }
        }
        listing.price_tier_1_price = p
      }
    }
  }

  // ── Wholesale price ──
  if (!isBlank(change.wholesalePrice)) {
    if (mode === 'retail') return fail('This produce has no wholesale price. Turn on wholesale in Edit produce first.', 'ఈ ఉత్పత్తికి హోల్‌సేల్ ధర లేదు. ముందుగా ఉత్పత్తిని సవరించు లో హోల్‌సేల్ ఆన్ చేయండి.')
    const typed = parsePrice(change.wholesalePrice, MAX_WHOLESALE_PRICE, { en: 'Wholesale price', te: 'హోల్‌సేల్ ధర' })
    if (typeof typed !== 'number') return { ok: false, error: typed }
    const wPack = n(saved.wholesale_pack_size)
    const hasPack = wPack !== null
    const p = hasPack && change.priceBasis === 'unit' ? round2(typed * (wPack as number)) : typed
    if (p !== current.wholesalePrice) {
      // Re-send the saved wholesale set with the new price, so it passes the
      // same normaliser as the form (min = pack, ₹/unit derived from a pack).
      const payload: Record<string, unknown> = {
        sale_mode: mode,
        wholesale_min_qty: saved.wholesale_min_qty ?? null,
        wholesale_pack_size: saved.wholesale_pack_size ?? null,
        wholesale_pack_price: hasPack ? p : null,
        wholesale_price: hasPack ? null : p,
        wholesale_transport_states: Array.isArray(saved.wholesale_transport_states) ? saved.wholesale_transport_states : [],
        wholesale_transport_rates: saved.wholesale_transport_rates ?? {},
      }
      const r = resolveWholesaleColumns(payload, unit)
      if (!r.ok) return { ok: false, error: r.error }
      if (r.columns) Object.assign(listing, r.columns)
    }
  }

  // Both: wholesale must stay cheaper than every retail price.
  if (Object.keys(listing).length) {
    const err = bothPricesError({ ...saved, ...listing })
    if (err) return { ok: false, error: err }
  }

  // ── Stock ──
  if (!isBlank(change.stock)) {
    const q = n(change.stock)
    if (q === null || q < 0 || q > MAX_HARVEST_QTY) return fail('Stock must be a number, 0 or more.', 'స్టాక్ 0 లేదా అంతకంటే ఎక్కువ సంఖ్య ఉండాలి.')
    if (!unitAllowsFractions(unit) && !Number.isInteger(q)) return fail(`Stock must be a whole number of ${unit}.`, `స్టాక్ పూర్తి సంఖ్యలో (${unit}) ఉండాలి.`)
    const stock = roundQty(q)
    if (stock !== current.stock) {
      if (harvest) {
        harvestWrite = { id: harvest.id, stock_qty: stock }
      } else {
        listing.stock_qty = stock
        // Same sold-out sync as Edit produce: only between these two states.
        if (stock > 0 && saved.status === 'sold_out') listing.status = 'available'
        else if (stock <= 0 && saved.status === 'available') listing.status = 'sold_out'
      }
    }
  }

  if (!Object.keys(listing).length && !harvestWrite) return { ok: true, unchanged: true }
  return { ok: true, listing, harvest: harvestWrite }
}

/** The row as it will look once a plan is saved (for the Excel preview). */
export function previewRow(saved: QuickEditListing, harvest: QuickEditHarvest | null | undefined, plan: QuickEditPlan): QuickEditRow {
  if (!plan.ok || plan.unchanged) return quickEditRow(saved, harvest)
  const h = harvest && plan.harvest ? { ...harvest, stock_qty: plan.harvest.stock_qty } : harvest
  return quickEditRow({ ...saved, ...plan.listing }, h)
}

/** A price change bigger than this share (up or down) asks "are you sure?". */
export const BIG_PRICE_CHANGE = 0.5

/** Is old → new a big jump (possible typing mistake)? */
export function isBigPriceChange(oldPrice: number | null | undefined, newPrice: unknown): boolean {
  const a = n(oldPrice)
  const b = n(newPrice)
  if (a === null || b === null || a <= 0 || b <= 0) return false
  return Math.abs(b - a) / a > BIG_PRICE_CHANGE
}

/** Most rows one save may carry (an aggregator has 100+ produce). */
export const MAX_QUICK_EDIT_ROWS = 500
