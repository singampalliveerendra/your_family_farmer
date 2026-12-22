import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cartBill, type BillGroup } from '@/lib/cartBill'
import { resolveBatchDeliveryFee } from '@/lib/delivery-fee'

const lakshmi: BillGroup = { farmerId: 'l', lines: [{ amount: 80 }, { amount: 300 }] }
const ravi: BillGroup = { farmerId: 'r', lines: [{ amount: 350 }] }
const rates = { feePercent: 2, base: 30, extra: 15 }

describe('cartBill', () => {
  it('two farmers: one delivery charge, one extra stop, and the fee', () => {
    const b = cartBill({ groups: [lakshmi, ravi], ...rates, riderDelivery: true })
    expect(b).toMatchObject({ goods: 730, fee: 15, delivery: 30, extraStops: 15, transport: 0, total: 790 })
    expect(b.farmers.map((f) => f.total)).toEqual([418, 372])
  })
  it('all pickup: no delivery charge', () => {
    expect(cartBill({ groups: [lakshmi, ravi], ...rates, riderDelivery: false })).toMatchObject({ delivery: 0, extraStops: 0, total: 745 })
  })
  it('cash, second farmer: the delivery charge is not paid again', () => {
    const b = cartBill({ groups: [ravi], ...rates, riderDelivery: true, baseCharged: true })
    expect(b).toMatchObject({ delivery: 0, extraStops: 15, total: 372 })
  })
  it('the courier charge is one per farmer, the highest of its lines, with no fee on it', () => {
    const b = cartBill({ groups: [{ farmerId: 'l', lines: [{ amount: 100, transport: 60 }, { amount: 100, transport: 90 }] }], ...rates, riderDelivery: false })
    expect(b).toMatchObject({ transport: 90, fee: 4, total: 294 })
  })
  it('rounds each line to the rupee first, like the server', () => {
    expect(cartBill({ groups: [{ farmerId: 'l', lines: [{ amount: 18.6 }, { amount: 18.6 }] }], ...rates, riderDelivery: false }).goods).toBe(38)
  })
  it('an empty cart costs nothing', () => {
    expect(cartBill({ groups: [], ...rates, riderDelivery: true }).total).toBe(0)
  })
  it('charges each batch exactly what the server would', () => {
    for (const n of [1, 2, 3, 4]) {
      const groups = Array.from({ length: n }, (_, i) => ({ farmerId: `f${i}`, lines: [{ amount: 100 }] }))
      const mine = cartBill({ groups, feePercent: 0, base: 30, extra: 15, riderDelivery: true }).farmers.map((f) => f.delivery)
      const server = groups.map((_, i) => resolveBatchDeliveryFee({
        charges: { base: 30, extra: 15 }, batchHomeDelivery: true, siblingHomeDelivery: i > 0, siblingCount: i, hasCheckoutId: true, clientChargeApplies: true,
      }))
      expect(mine).toEqual(server)
    }
  })
})

describe('the cart page (Stitch design, 2026-12-22)', () => {
  const cart = readFileSync(join(__dirname, '../../src/components/consumer/Cart.tsx'), 'utf8')
  it('the button shows the full bill, delivery included', () => {
    expect(cart).toMatch(/const payNow = oneByOne \? bill\.farmers\[0\]\.total : bill\.total/)
    expect(cart).not.toMatch(/Order & Pay/)
  })
  it('says what is missing instead of a dead grey button', () => {
    expect(cart).toMatch(/const problem = firstProblem\(\)/)
    expect(cart).toMatch(/scrollIntoView/)
  })
  it('after a cash order with items left, the buyer stays in the same checkout', () => {
    expect(cart).toMatch(/left > 0 && \(/)
    expect(cart).toMatch(/riderDelivery: anyRiderDelivery \|\| placed\.rider/)
  })
  it('a cancelled attempt drops its checkout id before the cancel is sent', () => {
    expect(cart.match(/forgetCheckout\(\)\n\s+(await|return) fetch\('\/api\/orders\/abandon'/g)?.length).toBe(3)
  })
  it('shows each farmer’s items total when there are several farmers', () => {
    expect(cart).toMatch(/farmerGroups\.length > 1 && \(\s*<p data-farmer-total/)
  })
  it('a deposit that was not paid says the order was not placed', () => {
    expect(cart).toContain("'Deposit not paid. Your order was not placed.'")
  })
  it('keeps every feature of the old cart', () => {
    for (const s of ['cargoByFarmer', 'pickupPhoneByFarmer', 'farmerPickupPhones', 'saveAddressForNext', 'chooseOtherAddress', 'preorderExpectedDate',
      'codDepositPercent', 'localMinMessage', 'cargoMinMessage', 'onClick={clear}', 'packsText', 'transportCharge']) expect(cart, s).toContain(s)
  })
})
