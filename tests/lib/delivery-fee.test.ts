import { describe, it, expect } from 'vitest'
import {
  computeDeliveryTotal,
  resolveBatchDeliveryFee,
  planDeliveryRefund,
  DEFAULT_DELIVERY_BASE_FEE,
  DEFAULT_DELIVERY_EXTRA_FEE,
  type RefundOrderRow,
  type DeliveryCharges,
} from '@/lib/delivery-fee'

const CHARGES: DeliveryCharges = { base: 30, extra: 15 }

describe('computeDeliveryTotal', () => {
  // The pricing rule itself: Rs30 for the first farmer and Rs15 for each one
  // after, so 1 farmer is Rs30, 2 is Rs45, 3 is Rs60.
  it('charges base for the first farmer and extra for each additional one', () => {
    expect(computeDeliveryTotal(1, CHARGES)).toBe(30)
    expect(computeDeliveryTotal(2, CHARGES)).toBe(45)
    expect(computeDeliveryTotal(3, CHARGES)).toBe(60)
  })

  // No farmers, or a garbage count, costs nothing instead of NaN.
  it('is 0 for an empty or nonsensical farmer count', () => {
    expect(computeDeliveryTotal(0, CHARGES)).toBe(0)
    expect(computeDeliveryTotal(-1, CHARGES)).toBe(0)
    expect(computeDeliveryTotal(NaN, CHARGES)).toBe(0)
    expect(computeDeliveryTotal(Infinity, CHARGES)).toBe(0)
  })

  // The total is always a whole rupee amount and never below zero.
  it('rounds to whole rupees and never goes negative', () => {
    expect(computeDeliveryTotal(2, { base: 30.4, extra: 15.6 })).toBe(46)
    expect(computeDeliveryTotal(2, { base: -30, extra: -15 })).toBe(0)
  })

  // Pins the fallback charges used before a moderator sets their own.
  it('ships with the launch defaults', () => {
    expect(DEFAULT_DELIVERY_BASE_FEE).toBe(30)
    expect(DEFAULT_DELIVERY_EXTRA_FEE).toBe(15)
  })
})

// The rule these tests exist to protect: the CLIENT'S flag may only turn the
// delivery charge ON. Before this was fixed, posting deliveryChargeApplies:false
// alongside home-delivery items bought free delivery.
describe('resolveBatchDeliveryFee', () => {
  const inputs = (over: Partial<Parameters<typeof resolveBatchDeliveryFee>[0]> = {}) =>
    resolveBatchDeliveryFee({
      charges: CHARGES,
      batchHomeDelivery: false,
      siblingHomeDelivery: false,
      siblingCount: 0,
      hasCheckoutId: false,
      clientChargeApplies: false,
      ...over,
    })

  // Nobody is delivering, so there is nothing to charge.
  it('charges nothing for a pure self-pickup checkout', () => {
    expect(inputs()).toBe(0)
  })

  // The first farmer in a home-delivery checkout carries the Rs30 base.
  it('charges the base on the opening batch of a home delivery', () => {
    expect(inputs({ batchHomeDelivery: true })).toBe(30)
  })

  // Each further farmer in the same checkout adds only the Rs15 extra, however
  // many have gone before.
  it('charges the extra on every later batch of the same checkout', () => {
    expect(inputs({ batchHomeDelivery: true, hasCheckoutId: true, siblingCount: 1 })).toBe(15)
    expect(inputs({ batchHomeDelivery: true, hasCheckoutId: true, siblingCount: 2 })).toBe(15)
  })

  // The security case: the browser saying 'no delivery charge' is overruled by
  // our own order rows, whether the delivery is in this batch or a sibling.
  it('IGNORES a client claiming no delivery charge when our own rows say otherwise', () => {
    // The exact attack: home-delivery lines + deliveryChargeApplies:false.
    expect(inputs({ batchHomeDelivery: true, clientChargeApplies: false })).toBe(30)
    // And via a sibling batch, when THIS batch is all self-pickup.
    expect(
      inputs({ siblingHomeDelivery: true, hasCheckoutId: true, siblingCount: 1, clientChargeApplies: false }),
    ).toBe(15)
  })

  // The flag is still honoured in the one direction that cannot be abused.
  it('lets the client flag turn the charge ON — paying more is not an attack', () => {
    // The first batch of a multi-farmer cart cannot see the other farmers'
    // lines yet, so an honest client hint is the only signal available.
    expect(inputs({ clientChargeApplies: true })).toBe(30)
  })

  // A lone order cannot pretend to be a later batch to pay Rs15 instead of
  // Rs30.
  it('cannot be downgraded to the cheap "extra" rate without real siblings', () => {
    // The old bug: a forged deliveryFarmerIndex:1 on a single-farmer order
    // bought 15 instead of 30. There is no such input any more, and with no
    // checkout_id the batch is by definition the first.
    expect(inputs({ batchHomeDelivery: true, hasCheckoutId: false, siblingCount: 99 })).toBe(30)
  })

  // Three farmers posted separately stamp 30 + 15 + 15, which is exactly the
  // whole-checkout total. The buyer is neither over- nor under-charged.
  it('stamps fees that sum to the whole-checkout formula', () => {
    // Three farmers, three POSTs. What they stamp must equal
    // computeDeliveryTotal(3) or the buyer is over- or under-charged.
    const stamped = [0, 1, 2].map((siblingCount) =>
      inputs({ batchHomeDelivery: true, hasCheckoutId: true, siblingCount }),
    )
    expect(stamped).toEqual([30, 15, 15])
    expect(stamped.reduce((a, b) => a + b, 0)).toBe(computeDeliveryTotal(3, CHARGES))
  })
})

// ── Refund planning ──────────────────────────────────────────────────────

let seq = 0
function row(over: Partial<RefundOrderRow> = {}): RefundOrderRow {
  seq += 1
  return {
    id: `o${seq}`,
    farmer_id: 'f1',
    status: 'confirmed',
    delivery_fee: 0,
    delivery_fee_refunded: 0,
    payment_status: 'paid',
    cashfree_order_id: `gg_cart_${seq}`,
    cashfree_payment_id: `${5000 + seq}`,
    razorpay_payment_id: null,
    ...over,
  }
}

describe('planDeliveryRefund', () => {
  // One farmer of two cancels: the buyer gets the Rs15 extra unit back, taken
  // off that farmer's own payment.
  it('refunds one extra unit when a non-last farmer leaves', () => {
    const a = row({ id: 'a', farmer_id: 'f1', delivery_fee: 30 })
    const b = row({ id: 'b', farmer_id: 'f2', delivery_fee: 15 })
    const plan = planDeliveryRefund([a, b], 'b', CHARGES)
    expect(plan.owed).toBe(15)
    expect(plan.allocations).toEqual([
      { orderId: 'b', amount: 15, newRefundedTotal: 15, cashfreeOrderId: b.cashfree_order_id, viaGateway: true, claimedOnly: false },
    ])
  })

  // Once the final farmer cancels there is nothing left to deliver, so every
  // delivery rupee still held comes back.
  it('refunds everything still held when the LAST farmer leaves', () => {
    const a = row({ id: 'a', farmer_id: 'f1', delivery_fee: 30 })
    const b = row({ id: 'b', farmer_id: 'f2', delivery_fee: 15, status: 'cancelled', delivery_fee_refunded: 15 })
    const plan = planDeliveryRefund([a, b], 'a', CHARGES)
    expect(plan.owed).toBe(30)
    expect(plan.allocations).toEqual([
      { orderId: 'a', amount: 30, newRefundedTotal: 30, cashfreeOrderId: a.cashfree_order_id, viaGateway: true, claimedOnly: false },
    ])
  })

  // Across two cancellations the buyer ends up with the full Rs45, including
  // the part still sitting on the row that cancelled first.
  it('sweeps the residual base off an already-cancelled row when the last farmer leaves', () => {
    // Farmer 1 (who carried the 30 base) cancels first and gets back only the
    // 15 drop, leaving 15 of base still held on their row. When farmer 2 then
    // leaves, the buyer must end up with the full 45 back — including that
    // residual sitting on the already-cancelled order.
    const a = row({ id: 'a', farmer_id: 'f1', delivery_fee: 30 })
    const b = row({ id: 'b', farmer_id: 'f2', delivery_fee: 15 })

    const first = planDeliveryRefund([a, b], 'a', CHARGES)
    expect(first.owed).toBe(15)
    expect(first.allocations.map((x) => x.orderId)).toEqual(['a'])

    const aAfter = { ...a, status: 'cancelled', delivery_fee_refunded: 15 }
    const second = planDeliveryRefund([aAfter, b], 'b', CHARGES)
    expect(second.owed).toBe(30)
    expect(first.owed + second.owed).toBe(computeDeliveryTotal(2, CHARGES))
    expect(second.allocations.map((x) => [x.orderId, x.amount])).toEqual([['b', 15], ['a', 15]])
  })

  // A farmer with two orders who cancels one is still delivering, so no
  // delivery refund is owed.
  it('refunds nothing while the farmer still has another live order', () => {
    const a1 = row({ id: 'a1', farmer_id: 'f1', delivery_fee: 30 })
    const a2 = row({ id: 'a2', farmer_id: 'f1', delivery_fee: 0 })
    const b = row({ id: 'b', farmer_id: 'f2', delivery_fee: 15 })
    const plan = planDeliveryRefund([a1, a2, b], 'a2', CHARGES)
    expect(plan).toEqual({ owed: 0, allocations: [] })
  })

  // Unpaid orders get no refund. You cannot return money that was never taken.
  it('never plans to give back money that was never captured', () => {
    const a = row({ id: 'a', farmer_id: 'f1', delivery_fee: 30, payment_status: 'pending', cashfree_payment_id: null })
    const b = row({ id: 'b', farmer_id: 'f2', delivery_fee: 15, payment_status: 'pending', cashfree_payment_id: null })
    expect(planDeliveryRefund([a, b], 'b', CHARGES)).toEqual({ owed: 0, allocations: [] })
  })

  // The buyer overpaid, so the money comes off whichever row actually captured
  // it. The refund follows the money, not the cancellation.
  it('pulls from a captured sibling when the cancelled row itself is unrefundable', () => {
    // "paid" with no payment id is not a capture we can refund against, but the
    // buyer still overpaid by one extra unit — so it comes off the row that did
    // capture. The refund follows the money, not the cancellation.
    const a = row({ id: 'a', farmer_id: 'f1', delivery_fee: 30 })
    const b = row({ id: 'b', farmer_id: 'f2', delivery_fee: 15, cashfree_payment_id: null })
    const plan = planDeliveryRefund([a, b], 'b', CHARGES)
    expect(plan.owed).toBe(15)
    expect(plan.allocations.map((x) => x.orderId)).toEqual(['a'])
  })

  // Money not taken through Cashfree is marked for the moderator to settle by
  // hand rather than being sent to the gateway.
  it('flags a non-gateway capture for manual settlement instead of a gateway refund', () => {
    const a = row({ id: 'a', farmer_id: 'f1', delivery_fee: 30 })
    const b = row({
      id: 'b', farmer_id: 'f2', delivery_fee: 15,
      payment_status: 'completed', cashfree_order_id: null, cashfree_payment_id: null,
    })
    const plan = planDeliveryRefund([a, b], 'b', CHARGES)
    expect(plan.owed).toBe(15)
    expect(plan.allocations[0].viaGateway).toBe(false)
    expect(plan.allocations[0].cashfreeOrderId).toBeNull()
    expect(plan.allocations[0].claimedOnly).toBe(false)
  })

  // USE: the buyer only said "I paid" (2026-12-18 audit). The plan still counts
  // the money, but marks it claimed-only so the manual refund waits for a check.
  it('marks a payment the buyer only CLAIMED, so its refund waits for a check', () => {
    const a = row({ id: 'a', farmer_id: 'f1', delivery_fee: 30 })
    const b = row({
      id: 'b', farmer_id: 'f2', delivery_fee: 15,
      payment_status: 'pending_confirmation', cashfree_order_id: null, cashfree_payment_id: null,
    })
    const [alloc] = planDeliveryRefund([a, b], 'b', CHARGES).allocations
    expect(alloc).toMatchObject({ orderId: 'b', viaGateway: false, claimedOnly: true })
  })

  // USE: orders paid through Razorpay before the 2026-09-18 switch. Razorpay is
  // switched off, so they can't be refunded from here — but the money WAS taken,
  // so they must still count as captured and be flagged for a manual refund.
  // Without this they'd look unpaid and the buyer would silently get nothing.
  it('flags a legacy Razorpay payment for manual refund, not silence', () => {
    const a = row({ id: 'a', farmer_id: 'f1', delivery_fee: 30 })
    const b = row({
      id: 'b', farmer_id: 'f2', delivery_fee: 15,
      cashfree_order_id: null, cashfree_payment_id: null, razorpay_payment_id: 'pay_OLD',
    })
    const plan = planDeliveryRefund([a, b], 'b', CHARGES)
    expect(plan.allocations).toEqual([
      { orderId: 'b', amount: 15, newRefundedTotal: 15, cashfreeOrderId: null, viaGateway: false, claimedOnly: false },
    ])
  })

  // A COD deposit WAS taken online, so its refund does go back through the
  // gateway.
  it('refunds a deposit-paid COD order through Cashfree', () => {
    const a = row({ id: 'a', farmer_id: 'f1', delivery_fee: 30 })
    const b = row({ id: 'b', farmer_id: 'f2', delivery_fee: 15, payment_status: 'deposit_paid' })
    expect(planDeliveryRefund([a, b], 'b', CHARGES).allocations[0].viaGateway).toBe(true)
  })

  // When the cancelled row has nothing left to give back, the refund is taken
  // from the sibling that still holds the money.
  it('spills over to a sibling when the cancelled row alone cannot cover it', () => {
    // The extra was stamped on the cancelled row but already refunded, so the
    // 15 has to come off the sibling that still holds base.
    const a = row({ id: 'a', farmer_id: 'f1', delivery_fee: 30 })
    const b = row({ id: 'b', farmer_id: 'f2', delivery_fee: 15, delivery_fee_refunded: 15 })
    const plan = planDeliveryRefund([a, b], 'b', CHARGES)
    expect(plan.owed).toBe(15)
    expect(plan.allocations).toEqual([
      { orderId: 'a', amount: 15, newRefundedTotal: 15, cashfreeOrderId: a.cashfree_order_id, viaGateway: true, claimedOnly: false },
    ])
  })

  // An unknown order id, or an empty checkout, plans no refund instead of
  // erroring.
  it('is a no-op when the cancelled order is not in the checkout', () => {
    const a = row({ id: 'a', delivery_fee: 30 })
    expect(planDeliveryRefund([a], 'nope', CHARGES)).toEqual({ owed: 0, allocations: [] })
    expect(planDeliveryRefund([], 'a', CHARGES)).toEqual({ owed: 0, allocations: [] })
  })

  // End to end: all three farmers cancel one by one and the buyer gets back
  // exactly the Rs60 that was charged, no row ever over-refunded.
  it('never refunds more than was stamped, across a full three-farmer teardown', () => {
    let rows: RefundOrderRow[] = [
      row({ id: 'a', farmer_id: 'f1', delivery_fee: 30 }),
      row({ id: 'b', farmer_id: 'f2', delivery_fee: 15 }),
      row({ id: 'c', farmer_id: 'f3', delivery_fee: 15 }),
    ]
    let refunded = 0
    for (const id of ['b', 'c', 'a']) {
      const plan = planDeliveryRefund(rows, id, CHARGES)
      refunded += plan.owed
      const byId = new Map(plan.allocations.map((x) => [x.orderId, x.newRefundedTotal]))
      rows = rows.map((r) => ({
        ...r,
        delivery_fee_refunded: byId.get(r.id) ?? r.delivery_fee_refunded,
        status: r.id === id ? 'cancelled' : r.status,
      }))
    }
    // Everyone gone, so the buyer is made whole exactly once.
    expect(refunded).toBe(computeDeliveryTotal(3, CHARGES))
    expect(rows.every((r) => (r.delivery_fee_refunded ?? 0) <= (r.delivery_fee ?? 0))).toBe(true)
  })
})
