import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { attachOrderExtras, orderExtraSelect, shapeOrderExtras } from '@/lib/orderExtras'
import { approvedSince, splitApproved } from '@/lib/farmerOrderSummary'

// A fake `orders` table that answers any column list, failing a select that
// names a column this "database" does not have, like PostgREST does.
function fakeDb(rows: Array<Record<string, unknown>>, missing: string[] = [], opts: { failCombined?: boolean } = {}) {
  const selects: string[] = []
  const client = {
    from: () => ({
      select: (cols: string) => ({
        in: async (_col: string, ids: string[]) => {
          selects.push(cols)
          const names = cols.split(',').map((c) => c.trim())
          // failCombined: refuse any select naming more than one extra group's
          // worth of columns, i.e. only the combined read, to force the fallback.
          if (opts.failCombined && names.length > 3) return { data: null, error: { code: '42703', message: 'forced' } }
          const bad = names.find((c) => missing.includes(c))
          if (bad) return { data: null, error: { code: '42703', message: `column orders.${bad} does not exist` } }
          return {
            data: rows.filter((r) => ids.includes(r.id as string)).map((r) => Object.fromEntries(names.map((n) => [n, r[n] ?? null]))),
            error: null,
          }
        },
      }),
    }),
  }
  return { client: client as unknown as SupabaseClient, selects }
}

const ROWS = [
  { id: 'a', farmer_resolved_at: '2026-12-01T10:00:00Z', order_type: 'wholesale', cargo_service: 'SRMT', cargo_paid_by: 'buyer', transport_charge: 120, transport_state: 'TS' },
  { id: 'b', farmer_resolved_at: null, order_type: null, cargo_service: null, cargo_paid_by: null, transport_charge: null, transport_state: null },
]
const ORDERS = [{ id: 'a', status: 'approved' }, { id: 'b', status: 'pending' }]

describe('attachOrderExtras', () => {
  it('is ONE read for all the extras on a migrated database (was one read each, in a row)', async () => {
    const { client, selects } = fakeDb(ROWS)
    const out = await attachOrderExtras(client, ORDERS, ['resolved', 'type', 'cargo'])
    expect(selects).toEqual([orderExtraSelect(['resolved', 'type', 'cargo'])])
    expect(out).toEqual([
      { id: 'a', status: 'approved', farmer_resolved_at: '2026-12-01T10:00:00Z', order_type: 'wholesale', cargo_service: 'SRMT', cargo_paid_by: 'buyer' },
      // Not a cargo parcel: no cargo fields, as attachCargo does. Unknown type = retail.
      { id: 'b', status: 'pending', farmer_resolved_at: null, order_type: 'retail' },
    ])
  })

  it('gives the same answer the old chain of separate reads gave', async () => {
    const extras = ['resolved', 'type', 'transport', 'cargo'] as const
    const combined = await attachOrderExtras(fakeDb(ROWS).client, ORDERS, [...extras])
    // Force the fallback: only the combined read is refused.
    const forced = fakeDb(ROWS, [], { failCombined: true })
    const separate = await attachOrderExtras(forced.client, ORDERS, [...extras])
    expect(forced.selects.length).toBe(1 + extras.length) // really took the fallback
    expect(separate).toEqual(combined)
  })

  it('a missing column loses only its own field, never the order list', async () => {
    const { client } = fakeDb(ROWS, ['cargo_service'])
    const out = await attachOrderExtras(client, ORDERS, ['resolved', 'type', 'cargo'])
    expect(out[0]).toEqual({ id: 'a', status: 'approved', farmer_resolved_at: '2026-12-01T10:00:00Z', order_type: 'wholesale' })
    expect(out.length).toBe(2)
  })

  it('every column missing: orders unchanged', async () => {
    const { client } = fakeDb(ROWS, ['farmer_resolved_at', 'order_type', 'cargo_service'])
    expect(await attachOrderExtras(client, ORDERS, ['resolved', 'type', 'cargo'])).toEqual(ORDERS)
  })

  it('no orders → no query', async () => {
    const { client, selects } = fakeDb(ROWS)
    expect(await attachOrderExtras(client, [], ['resolved'])).toEqual([])
    expect(selects).toEqual([])
  })

  it('transport: charge kept only when positive, state defaults to null', () => {
    const out = shapeOrderExtras(ORDERS, ROWS, ['transport'])
    expect(out[0]).toMatchObject({ transport_charge: 120, transport_state: 'TS' })
    expect(out[1]).toMatchObject({ transport_charge: 0, transport_state: null })
  })
})

describe('farmer dashboard week / month figures from one read', () => {
  const weekAgo = '2026-11-25T00:00:00.000Z'
  const monthStart = '2026-11-30T18:30:00.000Z' // 1 Dec, IST midnight
  const rows = [
    { id: '1', total_price: 100, created_at: '2026-11-20T10:00:00+00:00' }, // older than both
    { id: '2', total_price: 200, created_at: '2026-11-26T10:00:00+00:00' }, // week only
    { id: '3', total_price: 300, created_at: '2026-12-01T05:00:00+00:00' }, // both
    { id: '4', total_price: 400, created_at: '2026-11-30T18:30:00+00:00' }, // exactly month start: included
  ]

  it('reads back to the earlier start', () => {
    expect(approvedSince(weekAgo, monthStart)).toBe(weekAgo)
    expect(approvedSince('2026-12-20T00:00:00Z', monthStart)).toBe(monthStart) // late in the month
  })

  it('cuts the same lists the two queries returned (created_at >= start)', () => {
    const { weekOrders, monthOrders } = splitApproved(rows, weekAgo, monthStart)
    expect(weekOrders.map((r) => r.id)).toEqual(['2', '3', '4'])
    expect(monthOrders.map((r) => r.id)).toEqual(['3', '4'])
  })
})
