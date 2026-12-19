import { COURIER_NOT_READY, COURIER_COLUMNS, isCourierColumnMissing, withoutCourier, sendsByCargo } from '@/lib/courierOptions'
import { applyProfileCourier, forModerator, isCargoProfileError } from '@/lib/deliverySettings'
import { PACKS_NOT_READY, RETAIL_PACK_COLUMNS, applyRetailPackColumns, isPackColumnMissing } from '@/lib/packPricing'
import { createClient } from '@supabase/supabase-js'
import { applyRetailReach } from '@/lib/retailReach'
import { NextRequest, NextResponse } from 'next/server'
import { unitAllowsFractions } from '@/lib/saleStep'
import { isModeratorRequest, getModeratorZone } from '@/lib/moderator-session'
import { purchaseCountsFor } from '@/lib/purchaseCounts'
import { normalizeUrl } from '@/lib/links'
import { parseDeliveryMode } from '@/lib/fulfillment'
import { bothPricesError, resolveWholesaleBody, isWholesaleColumnMissing, WHOLESALE_NOT_READY } from '@/lib/wholesale'
import { SELLING_PLAN_REQUIRED_MODERATOR, isSellingPlanError } from '@/lib/sellingLock'
import { readWithSellingUntil, sellerOpen, type SellerVis } from '@/lib/sellerVisibility'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// Which DB status(es) each UI tab maps to. The "rejected" tab doubles as the
// home for moderator-suspended listings so a pulled listing is still visible.
const TAB_STATUS: Record<string, string[]> = {
  pending: ['pending_review'],
  active: ['available'],
  rejected: ['rejected', 'suspended'],
}

// GET — listings in the moderator's zone for one tab, newest-pending first.
// Each row carries the farmer's name so the card can show it.
export async function GET(req: NextRequest) {
  if (!isModeratorRequest(req)) {
    return NextResponse.json({ error: 'Moderator login required.' }, { status: 401 })
  }
  const zone = getModeratorZone(req)
  const supabase = svc()

  const tab = req.nextUrl.searchParams.get('tab') ?? 'pending'
  const statuses = TAB_STATUS[tab] ?? TAB_STATUS.pending

  // Farmers in this zone — listings are scoped through them.
  // account_type + selling_until: an aggregator without a Selling plan is
  // hidden from buyers, and the card says so (src/lib/sellerVisibility.ts).
  const { data: zoneFarmers, error: fErr, checked: visChecked } = await readWithSellingUntil((withVis) => (supabase
    .from('farmers')
    .select(withVis ? 'id, name, account_type, selling_until' : 'id, name')
    .eq('region_slug', zone)) as unknown as PromiseLike<{ data: Array<{ id: string; name: string } & SellerVis> | null; error: { message: string } | null }>)
  if (fErr) {
    console.error('[YFF moderator/listings] farmers query failed:', fErr.message)
    return NextResponse.json({ error: fErr.message }, { status: 500 })
  }
  const nameById = new Map((zoneFarmers ?? []).map((f) => [f.id, f.name]))
  const now = new Date()
  const hiddenIds = new Set(visChecked ? (zoneFarmers ?? []).filter((f) => !sellerOpen(f, now)).map((f) => f.id) : [])
  const farmerIds = (zoneFarmers ?? []).map((f) => f.id)
  if (farmerIds.length === 0) return NextResponse.json({ listings: [] })

  // Pending oldest-first (act on the longest-waiting first); others newest-first.
  const ascending = tab === 'pending'
  // Pack size + price, so a 100 g pack reads "₹100/100 g pack", not the derived
  // ₹/kg (2026-12-19). A database without the pack columns loads as before.
  const LIST_COLS = 'id, farmer_id, name, variety, method, unit, stock_qty, brix, price_tier_1_price, status, rejection_reason, created_at, harvest_date, shelf_life_days, rating_avg, review_count'
  const query = (cols: string) => supabase
    .from('produce_listings')
    .select(cols)
    .in('farmer_id', farmerIds)
    .in('status', statuses)
    .order('created_at', { ascending })
    .returns<Array<Record<string, unknown> & { id: string; farmer_id: string }>>()
  let { data: listings, error } = await query(`${LIST_COLS}, retail_pack_size, retail_pack_price`)
  if (error && isPackColumnMissing(error.message)) ({ data: listings, error } = await query(LIST_COLS))
  if (error) {
    console.error('[YFF moderator/listings] listings query failed:', error.message)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  // Purchase counts so the moderator can sort harvests by popularity.
  const counts = await purchaseCountsFor((listings ?? []).map((l) => l.id as string))
  const rows = (listings ?? []).map((l) => ({
    ...l,
    farmer_name: nameById.get(l.farmer_id) ?? '—',
    hidden_from_buyers: hiddenIds.has(l.farmer_id),
    purchase_count: counts[l.id as string] ?? 0,
  }))
  return NextResponse.json({ listings: rows })
}

const METHODS = ['natural', 'organic', 'low_chemical', 'chemical'] as const
const UNITS = ['kg', 'g', 'litre', 'dozen', 'piece', 'bunch'] as const

function toNum(v: unknown): number | null {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

// datetime-local string (or any parseable date) → stored UTC ISO, else null.
function toIso(v: unknown): string | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  const d = new Date(s)
  return isNaN(d.getTime()) ? null : d.toISOString()
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// A source-farmer id, or null. Ownership (that the farmer belongs to this
// aggregator) is the DB trigger's job — it guards every write path, not just
// this one.
function toUuid(v: unknown): string | null {
  const s = String(v ?? '').trim()
  return UUID_RE.test(s) ? s : null
}

// POST — moderator adds a produce listing on behalf of a farmer in their zone.
// Moderator-created listings are trusted, so they go live immediately
// (status 'available') rather than into the pending_review queue.
//   { farmer_id, name, variety?, method, unit, stock_qty?, description?,
//     brix?, price_tier_1_*, price_tier_2_*, availability_from?, availability_to?,
//     harvest_frequency?, harvest_frequency_count? }
export async function POST(req: NextRequest) {
  if (!isModeratorRequest(req)) {
    return NextResponse.json({ error: 'Moderator login required.' }, { status: 401 })
  }
  const zone = getModeratorZone(req)
  const supabase = svc()

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Invalid body.' }, { status: 400 })
  const b = body as Record<string, unknown>

  const farmer_id = String(b.farmer_id ?? '').trim()
  const name = String(b.name ?? '').trim()
  if (!farmer_id) return NextResponse.json({ error: 'Choose a farmer.' }, { status: 400 })
  if (!name) return NextResponse.json({ error: 'Harvest name is required.' }, { status: 400 })

  // Harvest date/time + shelf life are mandatory (drive the buyer freshness clock).
  const harvestDate = toIso(b.harvest_date)
  if (!harvestDate) return NextResponse.json({ error: 'Harvest date & time is required.' }, { status: 400 })
  const shelfLife = toNum(b.shelf_life_days)
  if (!shelfLife) return NextResponse.json({ error: 'Shelf life (days) is required.' }, { status: 400 })

  // The chosen farmer must belong to this moderator's zone.
  const { data: farmer } = await supabase
    .from('farmers').select('id, region_slug').eq('id', farmer_id).maybeSingle()
  if (!farmer || farmer.region_slug !== zone) {
    return NextResponse.json({ error: 'That farmer is not in your zone.' }, { status: 400 })
  }

  const methodRaw = String(b.method ?? 'natural')
  const method = (METHODS as readonly string[]).includes(methodRaw) ? methodRaw : 'natural'
  const unitRaw = String(b.unit ?? 'kg')
  const unit = (UNITS as readonly string[]).includes(unitRaw) ? unitRaw : 'kg'

  const price1 = toNum(b.price_tier_1_price)
  const price1Qty = toNum(b.price_tier_1_qty)
  const price2 = toNum(b.price_tier_2_price)
  const price2Qty = toNum(b.price_tier_2_qty)
  const price3 = toNum(b.price_tier_3_price)

  // Delivery method (pickup | courier | both). Charge & radius only apply when
  // the farmer offers courier — null for pickup-only, matching the farmer form.
  // Required: no silent 'pickup' default (see parseDeliveryMode).
  const deliveryMode = parseDeliveryMode(b.delivery_mode)
  if (!deliveryMode) {
    return NextResponse.json({ error: 'Choose a delivery method: Pickup only, Farmer courier, or Both.' }, { status: 400 })
  }

  const insert: Record<string, unknown> = {
    farmer_id,
    name,
    emoji: String(b.emoji ?? '📦') || '📦',
    method,
    unit,
    variety: String(b.variety ?? '').trim() || null,
    stock_qty: toNum(b.stock_qty),
    description: String(b.description ?? '').trim() || null,
    video_url: normalizeUrl(b.video_url as string | null | undefined),
    brix: toNum(b.brix),
    soil_organic_carbon: toNum(b.soil_organic_carbon),
    delivery_mode: deliveryMode,
    delivery_charge: deliveryMode === 'pickup' ? null : toNum(b.delivery_charge),
    delivery_radius_km: deliveryMode === 'pickup' ? null : toNum(b.delivery_radius_km),
    image_url: (typeof b.image_url === 'string' && b.image_url) ? b.image_url : null,
    availability_from: String(b.availability_from ?? '').trim() || null,
    availability_to: String(b.availability_to ?? '').trim() || null,
    harvest_frequency: String(b.harvest_frequency ?? '').trim() || null,
    harvest_frequency_count: toNum(b.harvest_frequency_count),
    harvest_date: harvestDate,
    shelf_life_days: shelfLife,
    // Smallest sellable quantity. Forced to whole units on piece/bunch, where
    // a fraction cannot be sold, and defaulted to 1 — the old behaviour.
    sale_step: unitAllowsFractions(unit) ? (toNum(b.sale_step) ?? 1) : 1,
    status: 'available',
  }
  // Aggregator attribution: which of the seller's source farmers grows this.
  // Only set when supplied — the trigger rejects an aggregator listing without
  // one and clears it for a plain farmer, so nothing here needs to know which
  // kind of seller this is.
  const sourceFarmerId = toUuid(b.source_farmer_id)
  if (sourceFarmerId) insert.source_farmer_id = sourceFarmerId
  if (price1) { insert.price_tier_1_price = price1; insert.price_tier_1_qty = price1Qty ?? 1 }
  if (price2 && price2Qty) { insert.price_tier_2_price = price2; insert.price_tier_2_qty = price2Qty }
  // Tier 3 sits just above tier 2's band (matches the farmer form's qty rule).
  if (price3) { insert.price_tier_3_price = price3; insert.price_tier_3_qty = (price2Qty ?? 1) + 1 }

  // Retail / Wholesale / Both (src/lib/wholesale.ts). Retail adds nothing —
  // the column defaults to 'retail' — so an un-migrated server is unaffected.
  const wholesale = resolveWholesaleBody(b, unit)
  if (!wholesale.ok) return NextResponse.json({ error: wholesale.error.en }, { status: 400 })
  if (wholesale.columns.sale_mode !== 'retail') Object.assign(insert, wholesale.columns)
  // Retail packs (2026-11-10): sent only by a form that knows packs, so an
  // older caller leaves them alone. Same rules as the farmer's; the per-unit
  // columns (sale step, tiers) are derived from the pack when one is set.
  // Delivery step (2026-11-10): sent only by a form that knows it, so an
  // older caller leaves the courier fields alone. The reach check below reads
  // the body, so the normalised reach is copied back onto it.
  for (const k of COURIER_COLUMNS) if (k in b) insert[k] = b[k]
  const courierErr = await applyProfileCourier(supabase, farmer_id, insert)
  if (courierErr) return NextResponse.json({ error: forModerator(courierErr.en) }, { status: 400 })
  if ('courier_type' in insert) Object.assign(b, { retail_reach: insert.retail_reach, retail_transport_rates: insert.retail_transport_rates })
  for (const k of RETAIL_PACK_COLUMNS) if (k in b) insert[k] = b[k]
  const packErr = applyRetailPackColumns(insert, unit)
  if (packErr) return NextResponse.json({ error: packErr.en }, { status: 400 })

  // Both: wholesale must be cheaper than every retail price (2026-11-05).
  // Local only / Transportable across AP & TG (2026-11-05).
  const reachErr = applyRetailReach(insert, b, deliveryMode)
  if (reachErr) return NextResponse.json({ error: reachErr.en }, { status: 400 })
  const priceErr = bothPricesError(insert)
  if (priceErr) return NextResponse.json({ error: priceErr.en }, { status: 400 })

  const create = (row: Record<string, unknown>) => supabase
    .from('produce_listings')
    .insert(row)
    .select('id')
    .single()
  let { data: created, error } = await create(insert)
  // No courier columns yet (scripts/courier-options-migration.sql): Local /
  // Pickup save without them; Cargo is refused rather than silently lost.
  if (error && isCourierColumnMissing(error.message)) {
    if (sendsByCargo(insert.courier_type)) return NextResponse.json({ error: COURIER_NOT_READY.en }, { status: 503 })
    ;({ data: created, error } = await create(withoutCourier(insert)))
  }
  // The profile has no cargo services (the DB trigger, scripts/delivery-settings-migration.sql).
  if (error && isCargoProfileError(error.message)) return NextResponse.json({ error: 'This farmer has no cargo services in their profile yet. Add them in the farmer’s Delivery settings first.' }, { status: 400 })
  if (error && isPackColumnMissing(error.message)) return NextResponse.json({ error: PACKS_NOT_READY.en }, { status: 503 })
  if (error && isWholesaleColumnMissing(error.message)) {
    return NextResponse.json({ error: WHOLESALE_NOT_READY.en }, { status: 503 })
  }
  if (error || !created) {
    if (error && isSellingPlanError(error.message)) return NextResponse.json({ error: SELLING_PLAN_REQUIRED_MODERATOR, code: 'SELLING_PLAN_REQUIRED' }, { status: 403 })
    console.error('[YFF moderator/listings POST] insert failed:', error?.message)
    return NextResponse.json({ error: error?.message ?? 'Could not add the harvest.' }, { status: 500 })
  }

  // Parity with the farmer flow: log a matching harvest row so this produce
  // becomes a sellable HARVEST (appears in the Fresh/Upcoming feeds with its own
  // stock), not just a template. The listing's stock is the harvest's sellable
  // quantity. Best-effort — never fail the listing save on it.
  //
  // No source_farmer_id: for an aggregator the trigger inherits it from the
  // listing we just created. (Before that inheritance existed this insert could
  // not create an aggregator's first harvest at all.)
  const harvestQty = toNum(b.stock_qty)
  const { error: hErr } = await supabase.from('harvests').insert({
    produce_listing_id: created.id,
    farmer_id,
    harvested_at: harvestDate,
    shelf_life_days: shelfLife,
    approx_quantity: harvestQty,
    stock_qty: harvestQty,
    unit,
  })
  if (hErr) console.error('[YFF moderator/listings POST] harvest insert failed:', hErr.message)

  return NextResponse.json({ id: created.id })
}
