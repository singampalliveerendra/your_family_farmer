import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { queueAndSend } from '@/lib/notify'
import { hasMoneyIn } from '@/lib/payment'
import { formatQty } from '@/lib/saleStep'

// Order WhatsApps: which rows, which words, which phone. The transport and the
// outbox live in notify.ts / whatsapp.ts; this file only decides WHAT to say.
//
// One approved template per message (body text is fixed in WhatsApp Manager —
// only the {{n}} values below come from here):
//   order_placed                buyer   {{1}} name  {{2}} order no.  {{3}} amount  {{4}} farmer
//   yff_farmer_new_order        farmer  {{1}} order no.  {{2}} buyer  {{3}} phone  {{4}} items (farmerItemsList)
//                                       {{5}} amount  {{6}} payment  {{7}} delivery
//   yff_order_cancelled         buyer   {{1}} name  {{2}} order no.  {{3}} farmer  {{4}} reason
//   yff_order_confirmed         buyer   {{1}} name  {{2}} order no.  {{3}} farmer  {{4}} date
//   yff_order_rescheduled       buyer   {{1}} name  {{2}} order no.  {{3}} farmer  {{4}} new date
//                                       {{5}} reason
//   yff_order_delivered         buyer   {{1}} name  {{2}} order no.  {{3}} farmer
//                                       button "Rate your order" → /consumer/{{1}}, see reviewButtonParam
//   yff_farmer_order_cancelled  farmer  {{1}} order no.  {{2}} buyer  {{3}} items  {{4}} reason
// Changing the COUNT or ORDER of values here without editing the template is
// rejected by Meta at send time (132000), so keep the two in step.

/** The order columns every message below is built from. */
export const NOTIFY_ORDER_COLS =
  'id, farmer_id, order_code, produce_name, quantity, unit, total_price, delivery_fee, platform_fee, ' +
  'buyer_name, buyer_phone, payment_method, payment_status, cod_deposit, delivery_type, ' +
  'delivery_address, delivery_city, delivery_pincode, pickup_location, created_at, status, fulfillment_date'

export type NotifyOrderRow = {
  id: string
  farmer_id: string
  order_code: string | null
  produce_name: string | null
  quantity: number | null
  unit: string | null
  total_price: number | null
  delivery_fee: number | null
  platform_fee: number | null
  buyer_name: string | null
  buyer_phone: string | null
  payment_method: string | null
  payment_status: string | null
  cod_deposit: number | null
  delivery_type: string | null
  delivery_address: string | null
  delivery_city: string | null
  delivery_pincode: string | null
  pickup_location: string | null
  created_at: string | null
  status?: string | null
  fulfillment_date?: string | null
}

type Farmer = { id: string; name: string | null; phone: string | null; account_type?: string | null }

/**
 * Meta rejects a template parameter that is empty, contains a newline or tab,
 * or has more than four spaces in a row (error 132018). Buyer-typed addresses
 * and names routinely do all three, so every value is squeezed through here.
 */
export function waParam(value: unknown, max = 200): string {
  const s = String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
  if (!s) return '-'
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** Rupees without the ₹ (the template already has it): "240", "1,240.50". */
export function formatRupees(n: number): string {
  return n.toLocaleString('en-IN', { maximumFractionDigits: 2 })
}

/** "YFF-20260929-0012", or "YFF-20260929-0012 (+2 more)" for a multi-line batch. */
export function orderCodeLabel(rows: NotifyOrderRow[]): string {
  const codes = rows.map((r) => r.order_code).filter((c): c is string => !!c)
  if (codes.length === 0) return '-'
  return codes.length === 1 ? codes[0] : `${codes[0]} (+${codes.length - 1} more)`
}

/** "Tomato 2 kg, Okra 0.5 kg" */
export function itemsSummary(rows: NotifyOrderRow[]): string {
  return rows
    .map((r) => `${r.produce_name ?? 'Item'} ${formatQty(r.quantity)} ${r.unit ?? ''}`.trim())
    .join(', ')
}

/** What the buyer pays: produce + delivery + platform fee, across the batch. */
export function buyerTotal(rows: NotifyOrderRow[]): number {
  return rows.reduce((s, r) => s + num(r.total_price) + num(r.delivery_fee) + num(r.platform_fee), 0)
}

/** What the farmer's produce sold for — the fees are not theirs. */
export function produceTotal(rows: NotifyOrderRow[]): number {
  return rows.reduce((s, r) => s + num(r.total_price), 0)
}

export function paymentLabel(rows: NotifyOrderRow[]): string {
  const r = rows[0]
  if (!r) return '-'
  if (r.payment_method === 'cod') {
    const deposit = rows.reduce((s, x) => s + num(x.cod_deposit), 0)
    return deposit > 0
      ? `Cash on delivery (₹${formatRupees(deposit)} advance paid online)`
      : 'Cash on delivery'
  }
  if (r.payment_method === 'upi') return 'UPI to you - please check you received it'
  return 'Paid online'
}

/** One line per fulfilment kind in the batch — a single order can mix them. */
export function deliveryLabel(rows: NotifyOrderRow[]): string {
  const parts: string[] = []
  const shipped = rows.find((r) => r.delivery_type === 'home_delivery' || r.delivery_type === 'courier')
  if (shipped) {
    const where = [shipped.delivery_address, shipped.delivery_city, shipped.delivery_pincode]
      .filter(Boolean)
      .join(', ')
    const kind = shipped.delivery_type === 'courier' ? 'Courier' : 'Home delivery'
    parts.push(where ? `${kind} - ${where}` : kind)
  }
  const pickup = rows.find((r) => r.delivery_type === 'self_pickup')
  if (pickup) {
    parts.push(pickup.pickup_location ? `Customer pickup at ${pickup.pickup_location}` : 'Customer pickup')
  }
  return parts.length ? parts.join('; ') : '-'
}

/**
 * Has the buyer been told this order exists? An online order is only real once
 * the money is in — before that it is a checkout the buyer may still abandon,
 * and announcing it (or later its cancellation) would be noise. Cash-only COD
 * and legacy UPI orders are real the moment they are placed.
 */
export function isOrderLive(row: Pick<NotifyOrderRow, 'payment_method' | 'payment_status' | 'cod_deposit'>): boolean {
  if (row.payment_method === 'upi') return true
  if (row.payment_method === 'cod') return !(num(row.cod_deposit) > 0) || hasMoneyIn(row.payment_status)
  return hasMoneyIn(row.payment_status)
}

export function groupByFarmer(rows: NotifyOrderRow[]): NotifyOrderRow[][] {
  const map = new Map<string, NotifyOrderRow[]>()
  for (const r of rows) {
    const list = map.get(r.farmer_id) ?? []
    list.push(r)
    map.set(r.farmer_id, list)
  }
  return [...map.values()].map((g) =>
    g.slice().sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) || a.id.localeCompare(b.id)),
  )
}

/** A batch's stable identity: its smallest row id, so any caller agrees on it. */
export function batchKey(rows: NotifyOrderRow[]): string {
  return rows.map((r) => r.id).sort()[0] ?? ''
}

/**
 * Who the buyer is told they ordered from. An aggregator sells produce other
 * farmers grew, so their business name alone hides the grower the buyer chose
 * them for: "Sri Agro (grown by Ramu, Sita)". A plain farmer, or an aggregator
 * pick with no grower recorded, is just the seller's name.
 */
export function sellerWithGrowers(sellerName: string | null, growerNames: (string | null | undefined)[]): string | null {
  const seen = new Set<string>()
  const growers: string[] = []
  for (const g of growerNames) {
    const n = String(g ?? '').trim()
    if (n && !seen.has(n.toLowerCase())) {
      seen.add(n.toLowerCase())
      growers.push(n)
    }
  }
  if (growers.length === 0) return sellerName
  const seller = String(sellerName ?? '').trim()
  return seller ? `${seller} (grown by ${growers.join(', ')})` : growers.join(', ')
}

export function placedBuyerParams(rows: NotifyOrderRow[], farmerName: string | null): string[] {
  return [
    waParam(rows[0]?.buyer_name, 60),
    waParam(orderCodeLabel(rows), 60),
    waParam(formatRupees(buyerTotal(rows)), 20),
    waParam(farmerName, 120),
  ]
}

/**
 * The farmer's item list (Trello card 2026-12: long orders lost items, and
 * commas made them hard to tell apart). Meta refuses a newline inside a
 * template value, so the items stay on one line, but numbered and split by
 * " | ": "3 items: 1) Tomato 2 kg | 2) Okra 0.5 kg | 3) Papaya 1 piece".
 * Items are never cut in half: when the list is longer than `max`, it shows the
 * items that fit and ends with "+2 more - see Orders in the app". One item is
 * just "Tomato 2 kg".
 */
export function farmerItemsList(rows: NotifyOrderRow[], max: number): string {
  const items = rows.map((r) => waParam(`${r.produce_name ?? 'Item'} ${formatQty(r.quantity)} ${r.unit ?? ''}`, 80))
  if (items.length === 0) return '-'
  if (items.length === 1) return items[0]
  const head = `${items.length} items: `
  const numbered = items.map((t, i) => `${i + 1}) ${t}`)
  const full = head + numbered.join(' | ')
  if (full.length <= max) return full
  let shown = numbered.length - 1
  for (; shown > 0; shown--) {
    const more = ` | +${items.length - shown} more - see Orders in the app`
    if ((head + numbered.slice(0, shown).join(' | ') + more).length <= max) break
  }
  const more = `+${items.length - shown} more - see Orders in the app`
  return shown > 0 ? `${head}${numbered.slice(0, shown).join(' | ')} | ${more}` : `${head}${more}`
}

/**
 * Meta caps a template body at 1024 characters once the values are filled in.
 * The fixed words of yff_farmer_new_order are not in this repo, so this keeps
 * a generous allowance for them and gives the items whatever is left of the
 * rest, between 300 (the old fixed cap) and 700.
 */
const FARMER_NEW_ORDER_TEMPLATE_TEXT = 320
const WA_BODY_MAX = 1024

export function farmerNewOrderParams(rows: NotifyOrderRow[]): string[] {
  const p = [
    waParam(orderCodeLabel(rows), 60),
    waParam(rows[0]?.buyer_name, 60),
    waParam(rows[0]?.buyer_phone, 20),
    '',
    waParam(formatRupees(produceTotal(rows)), 20),
    waParam(paymentLabel(rows), 80),
    waParam(deliveryLabel(rows), 300),
  ]
  const others = p.reduce((n, v) => n + v.length, 0)
  const room = Math.min(700, Math.max(300, WA_BODY_MAX - FARMER_NEW_ORDER_TEMPLATE_TEXT - others))
  p[3] = farmerItemsList(rows, room)
  return p
}

export type CancelledBy = 'buyer' | 'farmer'

export function cancelReason(by: CancelledBy, reason: string | null | undefined): string {
  if (by === 'buyer') return 'Cancelled at your request'
  const r = String(reason ?? '').trim()
  return r ? `The farmer could not complete this order (${r})` : 'The farmer could not complete this order'
}

export function cancelledParams(
  rows: NotifyOrderRow[],
  farmerName: string | null,
  by: CancelledBy,
  reason: string | null | undefined,
): string[] {
  return [
    waParam(rows[0]?.buyer_name, 60),
    waParam(orderCodeLabel(rows), 60),
    waParam(farmerName, 60),
    waParam(cancelReason(by, reason), 200),
  ]
}

/**
 * The pickup/delivery date as a buyer reads it: "Tue, 14 Oct, 10:30 am".
 * The farmer picks a date AND time, stored as UTC; shown in IST because that
 * is where every buyer is — the server's own zone is UTC on Vercel.
 */
export function formatFulfillment(iso: string | null | undefined): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  const opts = { timeZone: 'Asia/Kolkata' } as const
  const day = d.toLocaleDateString('en-IN', { ...opts, weekday: 'short', day: 'numeric', month: 'short' })
  const time = d.toLocaleTimeString('en-IN', { ...opts, hour: 'numeric', minute: '2-digit', hour12: true })
  return `${day}, ${time.toLowerCase()}`
}

/** A reason the person may have left blank — never a bare "-" on a phone. */
function reasonOrNotGiven(reason: string | null | undefined): string {
  const r = String(reason ?? '').trim()
  return r || 'Not given'
}

export function confirmedParams(row: NotifyOrderRow, farmerName: string | null): string[] {
  return [
    waParam(row.buyer_name, 60),
    waParam(row.order_code, 60),
    waParam(farmerName, 60),
    waParam(formatFulfillment(row.fulfillment_date), 40),
  ]
}

export function rescheduledParams(
  row: NotifyOrderRow,
  farmerName: string | null,
  reason: string | null | undefined,
): string[] {
  return [
    waParam(row.buyer_name, 60),
    waParam(row.order_code, 60),
    waParam(farmerName, 60),
    waParam(formatFulfillment(row.fulfillment_date), 40),
    waParam(reasonOrNotGiven(reason), 200),
  ]
}

export function deliveredParams(rows: NotifyOrderRow[], farmerName: string | null): string[] {
  return [
    waParam(rows[0]?.buyer_name, 60),
    waParam(orderCodeLabel(rows), 60),
    waParam(farmerName, 60),
  ]
}

/**
 * The end of the "Rate your order" button's URL. The template's button is
 * https://www.gogrameen.in/consumer/{{1}}, so this returns the path after
 * /consumer/. Reviews are per order line: one line opens that order's page,
 * where the review box is; a rider's bag of several lines opens the order list,
 * where each finished line has its own feedback button.
 */
export function reviewButtonParam(rows: Pick<NotifyOrderRow, 'id'>[]): string {
  return rows.length === 1 ? `orders/${rows[0].id}` : 'orders'
}

/** To the FARMER when the buyer cancels — so they don't harvest or pack it. */
export function farmerCancelledParams(row: NotifyOrderRow, reason: string | null | undefined): string[] {
  return [
    waParam(row.order_code, 60),
    waParam(row.buyer_name, 60),
    waParam(itemsSummary([row]), 300),
    waParam(reasonOrNotGiven(reason), 200),
  ]
}

/**
 * Should a reschedule be announced? Only a real change of date on an order
 * that is still going ahead — re-saving the same date (or the reason alone)
 * must not text the buyer "your date changed".
 */
export function isRealReschedule(
  previousIso: string | null | undefined,
  row: Pick<NotifyOrderRow, 'status' | 'fulfillment_date'>,
): boolean {
  if (row.status !== 'approved' || !row.fulfillment_date) return false
  const beforeMs = previousIso ? new Date(previousIso).getTime() : NaN
  const nowMs = new Date(row.fulfillment_date).getTime()
  return beforeMs !== nowMs
}

// ---------------------------------------------------------------------------
// Side-effecting entry points. Both are fire-and-forget: they schedule their
// work with after() so the caller's response (a checkout, a payment verify, a
// decline tap) is never held open or failed by WhatsApp.
// ---------------------------------------------------------------------------

async function loadFarmers(supabase: SupabaseClient, ids: string[]): Promise<Map<string, Farmer>> {
  const { data, error } = await supabase.from('farmers').select('id, name, phone, account_type').in('id', ids)
  if (error) console.error('[YFF orderNotify] farmers load failed:', error.message)
  return new Map(((data ?? []) as Farmer[]).map((f) => [f.id, f]))
}

/**
 * The grower's name for each aggregator order line: the pick's source farmer
 * first (that is who grew this batch), else the listing's. Best-effort and
 * separate from the order load, so an environment missing a source_farmer_id
 * column only loses the "grown by" words, never the message.
 */
async function loadGrowerNames(supabase: SupabaseClient, orderIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (orderIds.length === 0) return out
  try {
    const { data: links } = await supabase.from('orders').select('id, harvest_id, produce_listing_id').in('id', orderIds)
    const rows = (links ?? []) as { id: string; harvest_id: string | null; produce_listing_id: string | null }[]
    const harvestIds = [...new Set(rows.map((r) => r.harvest_id).filter((x): x is string => !!x))]
    const listingIds = [...new Set(rows.map((r) => r.produce_listing_id).filter((x): x is string => !!x))]

    const fromHarvest = new Map<string, string>()
    if (harvestIds.length) {
      const { data } = await supabase.from('harvests').select('id, source_farmer_id').in('id', harvestIds)
      for (const h of (data ?? []) as { id: string; source_farmer_id: string | null }[]) {
        if (h.source_farmer_id) fromHarvest.set(h.id, h.source_farmer_id)
      }
    }
    const fromListing = new Map<string, string>()
    if (listingIds.length) {
      const { data } = await supabase.from('produce_listings').select('id, source_farmer_id').in('id', listingIds)
      for (const l of (data ?? []) as { id: string; source_farmer_id: string | null }[]) {
        if (l.source_farmer_id) fromListing.set(l.id, l.source_farmer_id)
      }
    }

    const sourceOf = new Map<string, string>()
    for (const r of rows) {
      const sf = (r.harvest_id && fromHarvest.get(r.harvest_id)) || (r.produce_listing_id && fromListing.get(r.produce_listing_id))
      if (sf) sourceOf.set(r.id, sf)
    }
    const sfIds = [...new Set(sourceOf.values())]
    if (sfIds.length === 0) return out
    const { data: sfs } = await supabase.from('source_farmers').select('id, name').in('id', sfIds)
    const names = new Map(((sfs ?? []) as { id: string; name: string | null }[]).map((f) => [f.id, f.name ?? '']))
    for (const [orderId, sf] of sourceOf) {
      const n = names.get(sf)
      if (n) out.set(orderId, n)
    }
  } catch (e) {
    console.error('[YFF orderNotify] grower names load failed:', e)
  }
  return out
}

/**
 * "Order placed" to the buyer and "new order" to the farmer, once per farmer
 * batch. Safe to call more than once for the same orders (verify, webhook and
 * the reconcile cron all race to settle a payment): the outbox's dedupe key
 * collapses repeats into one message.
 */
export function notifyOrdersPlaced(supabase: SupabaseClient, orderIds: string[]): void {
  if (orderIds.length === 0) return
  after(async () => {
    try {
      const { data, error } = await supabase.from('orders').select(NOTIFY_ORDER_COLS).in('id', orderIds)
      if (error || !data) {
        console.error('[YFF orderNotify] placed: orders load failed:', error?.message)
        return
      }
      const rows = (data as unknown as NotifyOrderRow[]).filter(isOrderLive)
      if (rows.length === 0) return
      const groups = groupByFarmer(rows)
      const farmers = await loadFarmers(supabase, groups.map((g) => g[0].farmer_id))
      const aggregatorRowIds = rows
        .filter((r) => farmers.get(r.farmer_id)?.account_type === 'aggregator')
        .map((r) => r.id)
      const growers = await loadGrowerNames(supabase, aggregatorRowIds)

      for (const g of groups) {
        const farmer = farmers.get(g[0].farmer_id) ?? null
        const key = batchKey(g)
        const fromName = sellerWithGrowers(farmer?.name ?? null, g.map((r) => growers.get(r.id)))
        await queueAndSend(supabase, {
          phone: g[0].buyer_phone,
          event: 'order_placed',
          lang: 'en',
          body: placedBuyerParams(g, fromName),
          dedupeKey: `order_placed:${key}`,
          orderId: key,
        })
        await queueAndSend(supabase, {
          phone: farmer?.phone,
          event: 'farmer_new_order',
          lang: 'en',
          body: farmerNewOrderParams(g),
          dedupeKey: `farmer_new_order:${key}`,
          orderId: key,
        })
      }
    } catch (e) {
      console.error('[YFF orderNotify] placed threw:', e)
    }
  })
}

/**
 * "Order cancelled" to the buyer, and — when the buyer cancelled — to the
 * farmer as well. `row` is the order as loaded BEFORE the
 * cancel update — its payment_status is what tells us whether the buyer was
 * ever told the order existed (an unpaid online checkout never was).
 */
export function notifyOrderCancelled(
  supabase: SupabaseClient,
  row: { id: string },
  by: CancelledBy,
  reason: string | null | undefined,
): void {
  after(async () => {
    try {
      const { data, error } = await supabase.from('orders').select(NOTIFY_ORDER_COLS).eq('id', row.id).maybeSingle()
      if (error || !data) {
        console.error('[YFF orderNotify] cancelled: order load failed:', error?.message)
        return
      }
      const order = data as unknown as NotifyOrderRow
      if (!isOrderLive(order)) return
      const farmers = await loadFarmers(supabase, [order.farmer_id])
      const farmer = farmers.get(order.farmer_id) ?? null
      await queueAndSend(supabase, {
        phone: order.buyer_phone,
        event: 'order_cancelled',
        lang: 'en',
        body: cancelledParams([order], farmer?.name ?? null, by, reason),
        dedupeKey: `order_cancelled:${order.id}`,
        orderId: order.id,
      })
      // The farmer was told about this order when it was placed, so they must
      // be told it is off — otherwise they harvest and pack it for nobody. A
      // farmer decline needs no such message: the farmer pressed the button.
      if (by === 'buyer') {
        await queueAndSend(supabase, {
          phone: farmer?.phone,
          event: 'farmer_order_cancelled',
          lang: 'en',
          body: farmerCancelledParams(order, reason),
          dedupeKey: `farmer_order_cancelled:${order.id}`,
          orderId: order.id,
        })
      }
    } catch (e) {
      console.error('[YFF orderNotify] cancelled threw:', e)
    }
  })
}

async function loadOrders(supabase: SupabaseClient, ids: string[], tag: string): Promise<NotifyOrderRow[]> {
  const { data, error } = await supabase.from('orders').select(NOTIFY_ORDER_COLS).in('id', ids)
  if (error || !data) {
    console.error(`[YFF orderNotify] ${tag}: orders load failed:`, error?.message)
    return []
  }
  return (data as unknown as NotifyOrderRow[]).filter(isOrderLive)
}

/** "Order confirmed" to the buyer when the farmer approves and sets the date. */
export function notifyOrderConfirmed(supabase: SupabaseClient, orderId: string): void {
  after(async () => {
    try {
      const [order] = await loadOrders(supabase, [orderId], 'confirmed')
      if (!order) return
      const farmers = await loadFarmers(supabase, [order.farmer_id])
      await queueAndSend(supabase, {
        phone: order.buyer_phone,
        event: 'order_confirmed',
        lang: 'en',
        body: confirmedParams(order, farmers.get(order.farmer_id)?.name ?? null),
        dedupeKey: `order_confirmed:${order.id}`,
        orderId: order.id,
      })
    } catch (e) {
      console.error('[YFF orderNotify] confirmed threw:', e)
    }
  })
}

/**
 * "Date changed" to the buyer. `previousDate` is the fulfillment_date read
 * BEFORE the update, so a save that didn't move the date sends nothing. The
 * dedupe key names both dates: a double tap collapses, a second real move
 * still goes out.
 */
export function notifyOrderRescheduled(
  supabase: SupabaseClient,
  orderId: string,
  previousDate: string | null,
  reason: string | null | undefined,
): void {
  after(async () => {
    try {
      const [order] = await loadOrders(supabase, [orderId], 'rescheduled')
      if (!order || !isRealReschedule(previousDate, order)) return
      const farmers = await loadFarmers(supabase, [order.farmer_id])
      await queueAndSend(supabase, {
        phone: order.buyer_phone,
        event: 'order_rescheduled',
        lang: 'en',
        body: rescheduledParams(order, farmers.get(order.farmer_id)?.name ?? null, reason),
        dedupeKey: `order_rescheduled:${order.id}:${previousDate ?? ''}->${order.fulfillment_date}`,
        orderId: order.id,
      })
    } catch (e) {
      console.error('[YFF orderNotify] rescheduled threw:', e)
    }
  })
}

/**
 * "Order received" to the buyer once the handover code was accepted — by the
 * farmer (self-pickup, own delivery, courier) or the rider. A rider closes a
 * whole bag at once, so this takes several ids and sends one message per farmer.
 */
export function notifyOrdersDelivered(supabase: SupabaseClient, orderIds: string[]): void {
  if (orderIds.length === 0) return
  after(async () => {
    try {
      const rows = await loadOrders(supabase, orderIds, 'delivered')
      if (rows.length === 0) return
      const groups = groupByFarmer(rows)
      const farmers = await loadFarmers(supabase, groups.map((g) => g[0].farmer_id))
      for (const g of groups) {
        const key = batchKey(g)
        await queueAndSend(supabase, {
          phone: g[0].buyer_phone,
          event: 'order_delivered',
          lang: 'en',
          body: deliveredParams(g, farmers.get(g[0].farmer_id)?.name ?? null),
          urlButtonParam: reviewButtonParam(g),
          dedupeKey: `order_delivered:${key}`,
          orderId: key,
        })
      }
    } catch (e) {
      console.error('[YFF orderNotify] delivered threw:', e)
    }
  })
}
