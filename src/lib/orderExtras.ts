import type { SupabaseClient } from '@supabase/supabase-js'
import { attachFarmerResolved } from '@/lib/farmerResolve'
import { attachCargo, attachOrderType, attachTransport } from '@/lib/orderType'

/* The optional order columns that came with later migrations, added to rows
 * that are already loaded:
 *   resolved  → farmer_resolved_at          (farmer-resolve-migration.sql)
 *   type      → order_type                  (wholesale-migration.sql)
 *   cargo     → cargo_service, cargo_paid_by (courier-options-migration.sql)
 *   transport → transport_charge, transport_state (bulk-orders-migration.sql)
 *
 * Each used to be its own read of the same rows, one after another
 * (attachFarmerResolved → attachOrderType → attachCargo …): three or more extra
 * round trips on every order list, including the farmer's 25-second poll. Now
 * it is ONE read for all of them. They stay out of the main select for the
 * reason they always were: on a database missing one of these columns that
 * select would fail and blank the whole order list.
 *
 * If the combined read fails (some column is missing), it falls back to the
 * separate tolerant reads, run side by side, so a missing column still costs
 * only its own field. The fallback costs nothing on a migrated database. */

export type OrderExtra = 'resolved' | 'type' | 'cargo' | 'transport'

export const ORDER_EXTRA_COLUMNS: Record<OrderExtra, string> = {
  resolved: 'farmer_resolved_at',
  type: 'order_type',
  cargo: 'cargo_service, cargo_paid_by',
  transport: 'transport_charge, transport_state',
}

export type OrderExtraFields = {
  farmer_resolved_at?: string | null
  order_type?: 'retail' | 'wholesale'
  cargo_service?: string | null
  cargo_paid_by?: string | null
  transport_charge?: number
  transport_state?: string | null
}

export function orderExtraSelect(extras: OrderExtra[]): string {
  return ['id', ...extras.map((e) => ORDER_EXTRA_COLUMNS[e])].join(', ')
}

type ExtraRow = { id: string } & Record<string, unknown>

/** The same shaping each separate helper does, so the output is unchanged. */
export function shapeOrderExtras<T extends { id: string }>(
  orders: T[],
  rows: ExtraRow[],
  extras: OrderExtra[],
): Array<T & OrderExtraFields> {
  const by = new Map(rows.map((r) => [r.id, r]))
  const want = new Set(extras)
  return orders.map((o) => {
    const r = by.get(o.id)
    if (!r) return o
    const out: T & OrderExtraFields = { ...o }
    if (want.has('resolved')) out.farmer_resolved_at = (r.farmer_resolved_at as string | null | undefined) ?? null
    if (want.has('type')) out.order_type = r.order_type === 'wholesale' ? 'wholesale' : 'retail'
    if (want.has('transport')) {
      const t = Number(r.transport_charge)
      out.transport_charge = Number.isFinite(t) && t > 0 ? t : 0
      out.transport_state = (r.transport_state as string | null | undefined) ?? null
    }
    // Only a cargo parcel carries the cargo fields, as attachCargo does.
    if (want.has('cargo') && r.cargo_service) {
      out.cargo_service = r.cargo_service as string
      out.cargo_paid_by = (r.cargo_paid_by as string | null | undefined) ?? null
    }
    return out
  })
}

const SEPARATE: Record<OrderExtra, <T extends { id: string }>(s: SupabaseClient, o: T[]) => Promise<T[]>> = {
  resolved: attachFarmerResolved,
  type: attachOrderType,
  cargo: attachCargo,
  transport: attachTransport,
}

export async function attachOrderExtras<T extends { id: string }>(
  supabase: SupabaseClient,
  orders: T[],
  extras: OrderExtra[],
): Promise<Array<T & OrderExtraFields>> {
  if (orders.length === 0 || extras.length === 0) return orders
  try {
    const { data, error } = await supabase
      .from('orders')
      .select(orderExtraSelect(extras))
      .in('id', orders.map((o) => o.id))
    if (!error && data) return shapeOrderExtras(orders, data as unknown as ExtraRow[], extras)
  } catch { /* fall back below */ }
  // One column is missing somewhere: each group on its own, side by side.
  const parts = await Promise.all(extras.map((e) => SEPARATE[e](supabase, orders).catch(() => orders)))
  return orders.map((o, i) => Object.assign({}, o, ...parts.map((p) => p[i])))
}
