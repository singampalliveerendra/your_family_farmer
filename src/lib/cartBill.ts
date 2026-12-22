import { computePlatformFee } from './platform-fee'

/* The cart's bill, in the same way /api/orders/place adds it up, so the total
 * on "Place order" is the amount the payment page asks for. The old pay button
 * showed goods + platform fee and left the delivery charge out (2026-12-22).
 * Display only: the server works everything out again. Pure. */

export type BillGroup = {
  farmerId: string
  /** `amount` = the line's price. `transport` = the farmer's courier charge,
   *  only on lines that go by that courier. */
  lines: Array<{ amount: number; transport?: number | null }>
}

export type FarmerBill = { farmerId: string; goods: number; fee: number; delivery: number; transport: number; total: number }

export type CartBill = {
  goods: number
  fee: number
  /** The rider's trip — once per checkout. */
  delivery: number
  /** Added stops for the farmers after the first. */
  extraStops: number
  transport: number
  total: number
  /** Same order as `groups`: cash orders are placed one farmer at a time. */
  farmers: FarmerBill[]
}

export function cartBill({ groups, feePercent, base, extra, riderDelivery, baseCharged = false }: {
  /** In the order they will be placed: the first one carries the base charge. */
  groups: BillGroup[]
  feePercent: number
  base: number
  extra: number
  /** Does our rider deliver anything in this checkout? */
  riderDelivery: boolean
  /** An earlier farmer's order of this same checkout already paid the base. */
  baseCharged?: boolean
}): CartBill {
  const farmers = groups.map((g, i): FarmerBill => {
    const amounts = g.lines.map((l) => Math.round(l.amount))
    const goods = amounts.reduce((s, a) => s + a, 0)
    const fee = amounts.reduce((s, a) => s + computePlatformFee(a, feePercent), 0)
    const delivery = !riderDelivery ? 0 : Math.max(0, Math.round(i === 0 && !baseCharged ? base : extra))
    // One parcel per farmer: the highest of its lines' charges.
    const transport = g.lines.reduce((m, l) => Math.max(m, l.transport ?? 0), 0)
    return { farmerId: g.farmerId, goods, fee, delivery, transport, total: goods + fee + delivery + transport }
  })
  const sum = (k: 'goods' | 'fee' | 'delivery' | 'transport' | 'total') => farmers.reduce((s, f) => s + f[k], 0)
  const delivery = baseCharged ? 0 : farmers[0]?.delivery ?? 0
  return {
    goods: sum('goods'), fee: sum('fee'), delivery, extraStops: sum('delivery') - delivery,
    transport: sum('transport'), total: sum('total'), farmers,
  }
}
