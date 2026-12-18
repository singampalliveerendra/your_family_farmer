import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// The "I paid" button (2026-12-18 audit, 01-security M1 / 03-correctness K2).
//
// "I paid" is only for a DIRECT UPI order: the buyer paid the farmer's own UPI,
// outside the app, so nobody here has seen the money. Two holes were open:
//   1. Any unpaid order — cash, or an online (Cashfree) order whose payment
//      FAILED — could be marked "payment claimed" with a made-up reference.
//   2. Cancelling (or the farmer declining) a merely CLAIMED order recorded
//      "Refund initiated" for money that was never checked, so staff could pay
//      out a refund for a payment that never happened.
// Now: the claim is refused for anything but a direct UPI order, and a claimed
// order's refund is recorded as 'verify_payment' — check the money came in,
// then refund — never as an automatic 'initiated'.

const BUYER = '55555555-5555-4555-8555-555555555555'
const OTHER_BUYER = '66666666-6666-4666-8666-666666666666'
const FARMER = '11111111-1111-4111-8111-111111111111'
const UPI_ORDER = 'a0000000-0000-4000-8000-000000000001'
const CASHFREE_ORDER = 'a0000000-0000-4000-8000-000000000002'
const COD_ORDER = 'a0000000-0000-4000-8000-000000000003'

type Row = Record<string, unknown>
const db = { orders: [] as Row[] }

function reset() {
  const base = {
    consumer_id: BUYER, farmer_id: FARMER, status: 'pending', quantity: 2, total_price: 500,
    platform_fee: 0, delivery_fee: 0, delivery_fee_refunded: 0, cod_deposit: 0,
    produce_listing_id: null, harvest_id: null, checkout_id: null, order_code: 'YFF-1',
    cashfree_order_id: null, cashfree_payment_id: null, razorpay_payment_id: null,
    shipped_at: null, collected_at: null, received_at: null, delivery_status: null,
    created_at: '2026-12-18T00:00:00Z', utr_number: null, refund_status: null, refund_amount: null,
  }
  db.orders = [
    { ...base, id: UPI_ORDER, payment_method: 'upi', payment_status: 'pending' },
    { ...base, id: CASHFREE_ORDER, payment_method: 'cashfree', payment_status: 'failed', cashfree_order_id: 'gg_1' },
    { ...base, id: COD_ORDER, payment_method: 'cod', payment_status: 'pending' },
  ]
}

// A minimal PostgREST-ish builder over db.orders.
function query(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  let patch: Row | null = null
  let single = false
  const run = () => {
    if (table === 'platform_settings') return { data: { delivery_base_fee: 30, delivery_extra_fee: 15 }, error: null }
    if (table !== 'orders') return { data: single ? null : [], error: null }
    const rows = db.orders.filter((r) => filters.every((f) => f(r)))
    if (patch) { for (const r of rows) Object.assign(r, patch); return { data: rows.map((r) => ({ ...r })), error: null } }
    if (single) return { data: rows[0] ? { ...rows[0] } : null, error: null }
    return { data: rows.map((r) => ({ ...r })), error: null }
  }
  const b: Record<string, unknown> = {
    select: () => b,
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b },
    in: (c: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[c])); return b },
    not: (c: string, op: string, list: string) => {
      const vals = list.replace(/[()"]/g, '').split(',')
      filters.push((r) => !(op === 'in' && vals.includes(String(r[c]))))
      return b
    },
    update: (p: Row) => { patch = p; return b },
    maybeSingle: () => { single = true; return b },
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
  }
  return b
}
const fakeSupabase = { from: (t: string) => query(t), rpc: async () => ({ data: true, error: null }) }
vi.mock('@supabase/supabase-js', () => ({ createClient: () => fakeSupabase }))

let buyer: string | null = BUYER
vi.mock('@/lib/session', async (orig) => ({
  ...(await orig<typeof import('@/lib/session')>()),
  getConsumerSessionFromRequest: () => (buyer ? { consumerId: buyer } : null),
}))
vi.mock('@/lib/farmer-session', async (orig) => ({
  ...(await orig<typeof import('@/lib/farmer-session')>()),
  getFarmerSessionFromRequest: () => ({ farmerId: FARMER }),
}))
vi.mock('@/lib/orderNotify', () => ({ notifyOrderCancelled: vi.fn() }))
const refundCashfreeOrder = vi.fn()
vi.mock('@/lib/cashfree', async (orig) => ({
  ...(await orig<typeof import('@/lib/cashfree')>()),
  refundCashfreeOrder: (...a: unknown[]) => refundCashfreeOrder(...a),
}))

const claimed = await import('@/app/api/consumer/orders/payment-claimed/route')
const cancel = await import('@/app/api/consumer/orders/[id]/cancel/route')
const decline = await import('@/app/api/farmer/orders/[id]/decline/route')

const claim = (orderIds: string[], utr = '123456') => claimed.POST(new NextRequest('http://localhost/api/consumer/orders/payment-claimed', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderIds, utr }),
}))
const cancelOrder = (id: string) => cancel.POST(new NextRequest(`http://localhost/api/consumer/orders/${id}/cancel`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}),
}), { params: Promise.resolve({ id }) })
const declineOrder = (id: string) => decline.POST(new NextRequest(`http://localhost/api/farmer/orders/${id}/decline`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reason: 'No stock' }),
}), { params: Promise.resolve({ id }) })
const row = (id: string) => db.orders.find((r) => r.id === id)!

beforeEach(() => { reset(); buyer = BUYER; refundCashfreeOrder.mockReset() })

describe('"I paid" — only for a direct UPI order', () => {
  it('a direct UPI order is marked "payment claimed" with the reference', async () => {
    const r = await claim([UPI_ORDER])
    expect(r.status).toBe(200)
    expect(row(UPI_ORDER)).toMatchObject({ payment_status: 'pending_confirmation', utr_number: '123456' })
  })
  it('an online order whose payment FAILED cannot be claimed — the gateway decides', async () => {
    const r = await claim([CASHFREE_ORDER])
    expect(r.status).toBe(409)
    expect(row(CASHFREE_ORDER)).toMatchObject({ payment_status: 'failed', utr_number: null })
  })
  it('a cash (COD) order cannot be claimed — the cash is paid at handover', async () => {
    expect((await claim([COD_ORDER])).status).toBe(409)
    expect(row(COD_ORDER).payment_status).toBe('pending')
  })
  it('a batch with any non-UPI order is refused whole; nothing changes', async () => {
    expect((await claim([UPI_ORDER, CASHFREE_ORDER])).status).toBe(409)
    expect(row(UPI_ORDER).payment_status).toBe('pending')
  })
  it('still refuses someone else’s order', async () => {
    buyer = OTHER_BUYER
    expect((await claim([UPI_ORDER])).status).toBe(403)
  })
})

describe('cancel after "I paid" — no automatic refund for an unchecked claim', () => {
  it('Ravi: claims with a made-up reference, then cancels → refund waits for a payment check', async () => {
    await claim([UPI_ORDER], '999999')
    const r = await cancelOrder(UPI_ORDER)
    const j = await r.json()
    expect(r.status).toBe(200)
    expect(row(UPI_ORDER)).toMatchObject({ status: 'cancelled', refund_status: 'verify_payment', refund_amount: 500 })
    expect(j).toMatchObject({ refundInitiated: false, refundNeedsCheck: true, refundAmount: 500 })
    expect(refundCashfreeOrder).not.toHaveBeenCalled()
  })
  it('a payment the farmer CONFIRMED is still refunded as before ("initiated")', async () => {
    row(UPI_ORDER).payment_status = 'completed'
    const j = await (await cancelOrder(UPI_ORDER)).json()
    expect(row(UPI_ORDER)).toMatchObject({ status: 'cancelled', refund_status: 'initiated', refund_amount: 500 })
    expect(j).toMatchObject({ refundInitiated: true, refundNeedsCheck: false })
  })
  it('an unpaid order records no refund at all', async () => {
    await cancelOrder(UPI_ORDER)
    expect(row(UPI_ORDER)).toMatchObject({ status: 'cancelled', refund_status: null, refund_amount: null })
  })
})

describe('farmer declines a claimed order — same rule', () => {
  it('claimed only → verify_payment (the farmer checks their UPI first)', async () => {
    row(UPI_ORDER).payment_status = 'pending_confirmation'
    const j = await (await declineOrder(UPI_ORDER)).json()
    expect(row(UPI_ORDER)).toMatchObject({ status: 'declined', refund_status: 'verify_payment' })
    expect(j.refundStatus).toBe('verify_payment')
  })
  it('confirmed payment → initiated, as before', async () => {
    row(UPI_ORDER).payment_status = 'completed'
    await declineOrder(UPI_ORDER)
    expect(row(UPI_ORDER)).toMatchObject({ status: 'declined', refund_status: 'initiated' })
  })
})

describe('delivery-charge refund on a sibling order — same rule', () => {
  it('a sibling the buyer only claimed is marked verify_payment, a confirmed one initiated', async () => {
    const { applySiblingDeliveryRefunds } = await import('@/lib/delivery-refund')
    const SIB_CLAIMED = 'b0000000-0000-4000-8000-000000000001'
    const SIB_CONFIRMED = 'b0000000-0000-4000-8000-000000000002'
    db.orders.push({ id: SIB_CLAIMED, refund_status: null }, { id: SIB_CONFIRMED, refund_status: null })
    const alloc = { amount: 15, newRefundedTotal: 15, cashfreeOrderId: null, viaGateway: false }
    await applySiblingDeliveryRefunds(fakeSupabase as never, {
      owed: 30,
      allocations: [
        { ...alloc, orderId: SIB_CLAIMED, claimedOnly: true },
        { ...alloc, orderId: SIB_CONFIRMED, claimedOnly: false },
      ],
    }, UPI_ORDER)
    expect(row(SIB_CLAIMED).refund_status).toBe('verify_payment')
    expect(row(SIB_CONFIRMED).refund_status).toBe('initiated')
    expect(refundCashfreeOrder).not.toHaveBeenCalled()
  })
})
