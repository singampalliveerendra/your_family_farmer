import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getFarmerSessionFromRequest, refreshFarmerSessionCookie } from '@/lib/farmer-session'
import { attachOrderExtras, type OrderExtra } from '@/lib/orderExtras'
import { approvedSince, splitApproved, type ApprovedRow } from '@/lib/farmerOrderSummary'
import { jsonWithEtag } from '@/lib/etag'
import { FARMER_ORDER_COLUMNS, FARMER_ORDER_PREORDER_COLUMNS, FARMER_ORDER_SELF_COLUMNS } from '@/lib/orderColumns'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// farmer_resolved_at, order_type and the cargo fields, in ONE extra read
// (src/lib/orderExtras.ts). They were three reads one after another.
const EXTRAS: OrderExtra[] = ['resolved', 'type', 'cargo']

// The farmer's orders, read with the service role and scoped to the farmer id
// carried by the signed session cookie.
//
// This replaces the browser reading `orders` directly with the anon key. The
// old client queries already filtered `.eq('farmer_id', farmerData.id)`, but
// that filter was a suggestion: the anon key ships in the JS bundle, so anyone
// could send a different farmer_id — or drop the filter entirely — and read
// every buyer's phone, address and handover code. Here the id comes from the
// cookie and the caller cannot influence it.
//
// ?scope=active  → the dashboard's active list (pending / approved-awaiting /
//                  buyer-cancelled-unacknowledged) plus the summary counts.
// ?scope=all     → the full Orders page list.
export async function GET(req: NextRequest) {
  const session = getFarmerSessionFromRequest(req)
  if (!session) return NextResponse.json({ error: 'Please log in.' }, { status: 401 })

  const scope = req.nextUrl.searchParams.get('scope') === 'active' ? 'active' : 'all'

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  if (scope === 'all') {
    // Ask for the pre-order columns, then drop them if this database has not
    // run scripts/preorder-migration.sql — the farmer's order list must never
    // go blank over a column that only adds a badge.
    const listAll = (columns: string) => supabase
      .from('orders')
      .select(columns)
      .eq('farmer_id', session.farmerId)
      .order('created_at', { ascending: false })
      .limit(500)

    // Optional columns, most first. Each fallback drops one migration's worth,
    // so a missing self-order column doesn't also cost the pre-order badge.
    let { data, error } = await listAll(FARMER_ORDER_COLUMNS + FARMER_ORDER_PREORDER_COLUMNS + FARMER_ORDER_SELF_COLUMNS)
    if (error) {
      ;({ data, error } = await listAll(FARMER_ORDER_COLUMNS + FARMER_ORDER_PREORDER_COLUMNS))
    }
    if (error) {
      ;({ data, error } = await listAll(FARMER_ORDER_COLUMNS))
    }

    if (error) {
      console.error('[YFF farmer/orders] list failed:', error.message)
      return NextResponse.json({ error: 'Could not load orders.' }, { status: 500 })
    }
    // The later-migration columns ride on one separate tolerant read.
    const orders = await attachOrderExtras(supabase, (data ?? []) as unknown as Array<{ id: string }>, EXTRAS)
    // ETag: the Orders page polls this every 25 s; an unchanged list is a
    // body-less 304 instead of up to 500 orders again (src/lib/etag.ts).
    const res = jsonWithEtag(req, { orders })
    refreshFarmerSessionCookie(res, session)
    return res
  }

  // Dashboard: the active list plus the three summary figures the tiles show.
  // Local midnight is the client's, so it is passed in rather than computed
  // here — a farmer in IST and a server in UTC disagree about "today".
  const todayStartRaw = req.nextUrl.searchParams.get('todayStart')
  const todayStart = todayStartRaw && !Number.isNaN(Date.parse(todayStartRaw))
    ? todayStartRaw
    : new Date(new Date().setHours(0, 0, 0, 0)).toISOString()
  const monthStartRaw = req.nextUrl.searchParams.get('monthStart')
  const monthStart = monthStartRaw && !Number.isNaN(Date.parse(monthStartRaw))
    ? monthStartRaw
    : new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString()

  const activeList = (columns: string) => supabase
    .from('orders')
    .select(columns)
    .eq('farmer_id', session.farmerId)
    .or('status.eq.pending,status.eq.approved,and(status.eq.cancelled,acknowledged_at.is.null)')
    .order('created_at', { ascending: false })

  // The week's and the month's approved orders: one read back to the earlier
  // start, cut in two below (src/lib/farmerOrderSummary.ts).
  const [activeFirst, approvedRes, todayRes] = await Promise.all([
    activeList(FARMER_ORDER_COLUMNS + FARMER_ORDER_PREORDER_COLUMNS + FARMER_ORDER_SELF_COLUMNS),
    supabase
      .from('orders')
      .select('id, total_price, created_at')
      .eq('farmer_id', session.farmerId)
      .eq('status', 'approved')
      .gte('created_at', approvedSince(weekAgo, monthStart)),
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('farmer_id', session.farmerId)
      .gte('created_at', todayStart),
  ])

  // Same fallback as the 'all' branch: without the pre-order migration the
  // select fails outright, and a dashboard with no orders on it is far worse
  // than one without a pre-order badge.
  let activeRes = activeFirst
  if (activeRes.error) activeRes = await activeList(FARMER_ORDER_COLUMNS + FARMER_ORDER_PREORDER_COLUMNS)
  if (activeRes.error) activeRes = await activeList(FARMER_ORDER_COLUMNS)

  if (activeRes.error) {
    console.error('[YFF farmer/orders] active failed:', activeRes.error.message)
    return NextResponse.json({ error: 'Could not load orders.' }, { status: 500 })
  }

  const { weekOrders, monthOrders } = splitApproved((approvedRes.data ?? []) as ApprovedRow[], weekAgo, monthStart)
  const res = jsonWithEtag(req, {
    orders: await attachOrderExtras(supabase, (activeRes.data ?? []) as unknown as Array<{ id: string }>, EXTRAS),
    weekOrders,
    monthOrders,
    todayCount: todayRes.count ?? 0,
  })
  refreshFarmerSessionCookie(res, session)
  return res
}
