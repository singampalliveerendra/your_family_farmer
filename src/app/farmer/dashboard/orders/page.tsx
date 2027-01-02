'use client'

import { Suspense, useState, useEffect, useCallback, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useOrderPolling } from '@/lib/useOrderPolling'
import { useLang } from '@/lib/LanguageContext'
import OrderCard, { type FarmerOrder as Order, isResolved } from '@/components/farmer/OrderCard'
import { DeclineReasonSheet, DeclineSuccessSheet } from '@/components/farmer/DeclineSheets'
import { ordersInReportWindow } from '@/lib/orderReport'
import OrderReportSheet from '@/components/farmer/OrderReportSheet'
import OrderSearchBox from '@/components/OrderSearchBox'
import { farmerOrderIndex } from '@/lib/orderSearch'
import { useOrderSearch } from '@/lib/useOrderSearch'
import { useSearchHighlight } from '@/lib/useSearchHighlight'
import { farmerFetch, isFarmerSessionExpired, requireFarmerSession } from '@/lib/farmer-auth-client'
import { CalendarIcon, ORDER_PLAIN, OrderLine, OrderLoading, OrderNotice, OrdersHeader, OrderTag, ReceiptIcon } from '@/components/consumer/OrderParts'
import { OrderBox, OrderLinkButton, OrderSummary } from '@/components/farmer/SellerOrderParts'
import { BoxIcon, BTN_OUTLINE, rupees, SELLER_CARD, SELLER_NOTE } from '@/components/farmer/SellerParts'
import AggregatorOrdersTabs from '@/components/aggregator/OrdersTabs'

type StatusFilter = 'all' | 'pending' | 'approved' | 'shipped' | 'completed' | 'declined' | 'cancelled'
type TimeFilter = 'today' | 'week' | 'month' | 'all'

// An order the farmer can still act on (approve/decline, mark picked-up/shipped,
// or acknowledge a buyer cancellation). Everything else is terminal history.
function isActionable(o: Order): boolean {
  if (o.status === 'pending') return true
  if (o.status === 'approved') return !isResolved(o)
  if (o.status === 'cancelled') return !o.acknowledged_at
  return false // declined is always terminal
}

// Which status bucket an order belongs to (drives the status filter chips).
function bucketOf(o: Order): Exclude<StatusFilter, 'all'> {
  if (o.status === 'pending') return 'pending'
  if (o.status === 'declined') return 'declined'
  if (o.status === 'cancelled') return 'cancelled'
  // approved: resolved (collected / received / delivered) → completed; shipped
  // (farmer marked it shipped, buyer hasn't confirmed yet) → shipped; otherwise
  // it's approved-and-awaiting dispatch.
  if (isResolved(o)) return 'completed'
  if (o.shipped_at) return 'shipped'
  return 'approved'
}

function OrdersPageInner() {
  const searchParams = useSearchParams()
  const { tx, L } = useLang()
  const [orders, setOrders] = useState<Order[]>([])
  const [farmerId, setFarmerId] = useState<string | null>(null)
  const [farmerName, setFarmerName] = useState<string>('')
  const [showReport, setShowReport] = useState(false)
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all')
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null)
  const [processingPaidId, setProcessingPaidId] = useState<string | null>(null)
  const [decliningOrder, setDecliningOrder] = useState<Order | null>(null)
  const [declineResult, setDeclineResult] = useState<
    { buyerName: string | null; amount: number | null; refundInitiated: boolean; needsCheck?: boolean } | null
  >(null)

  // Honour ?status=<bucket> and ?time=<window> deep links from the dashboard
  // (e.g. the pending banner opens ?status=pending; the "My order details" card
  // opens ?time=today).
  useEffect(() => {
    const s = searchParams.get('status')
    if (s && ['pending', 'approved', 'shipped', 'completed', 'declined', 'cancelled'].includes(s)) {
      setStatusFilter(s as StatusFilter)
    }
    const t = searchParams.get('time')
    if (t && ['today', 'week', 'month', 'all'].includes(t)) {
      setTimeFilter(t as TimeFilter)
    }
  }, [searchParams])

  // Silent refresh keeps the spinner only for the very first load.
  // Fingerprint of the last list received; sent back on each poll so an
  // unchanged list comes back as an empty 304 (see src/lib/etag.ts).
  const ordersEtag = useRef<string | null>(null)
  const sessionChecked = useRef(false)

  const load = useCallback(async (silent = false) => {
    // Verified against the session cookie, not just localStorage: without this
    // an expired session renders a full orders list whose every button 401s.
    // Once per visit is enough — after that a poll goes straight to the orders
    // route, whose own 401 sends an expired login to the login page
    // (farmerFetch), instead of a second server call every 25 s.
    if (!silent || !sessionChecked.current) {
      const farmerId = await requireFarmerSession()
      if (!farmerId) return
      sessionChecked.current = true
      setFarmerId(farmerId)
    }

    if (!silent) setLoading(true)
    // Explicit columns: handover_otp is deliberately NOT fetched — the pickup
    // code must come from the customer, so the farmer's browser never sees it.
    // Every status is fetched (this page is the full orders hub).
    // Read through the API route, not the anon key. The farmer id is taken from
    // the signed session cookie server-side, so the scoping is enforced rather
    // than merely requested — the old .eq('farmer_id', ...) here was a filter
    // anyone could change or drop.
    const r = await farmerFetch('/api/farmer/orders?scope=all', {
      headers: ordersEtag.current ? { 'If-None-Match': ordersEtag.current } : undefined,
    }).catch(() => null)
    // 304: nothing changed since the last poll — keep the list on screen.
    if (r?.status === 304) { setLoading(false); return }
    const json = r && r.ok ? await r.json().catch(() => null) : null
    if (r?.ok && json) ordersEtag.current = r.headers.get('ETag')

    setOrders((json?.orders ?? []) as Order[])
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  // Farmer name for the PDF report header (fetched once when we know the id).
  useEffect(() => {
    if (!farmerId) return
    let active = true
    void supabase
      .from('farmers')
      .select('name')
      .eq('id', farmerId)
      .single()
      .then(({ data }) => { if (active && data?.name) setFarmerName(data.name) })
    return () => { active = false }
  }, [farmerId])


  // Keep this page live: a buyer can cancel after it loaded. Without this the
  // farmer would keep seeing the order as actionable — and could approve/ship a
  // cancelled order — until a manual refresh. Refetch (silently) on any order
  // change for this farmer, and whenever the tab regains focus as a safety net
  // for dropped websockets on spotty 4G.
  // Polling, not realtime: `orders` is no longer readable with the anon key, and
  // a postgres_changes subscription on a table the role can't SELECT goes quiet
  // without erroring. See src/lib/useOrderPolling.ts.
  useOrderPolling(() => load(true), !!farmerId)

  useEffect(() => {
    const refetch = () => { if (document.visibilityState === 'visible') void load(true) }
    document.addEventListener('visibilitychange', refetch)
    window.addEventListener('focus', refetch)
    return () => {
      document.removeEventListener('visibilitychange', refetch)
      window.removeEventListener('focus', refetch)
    }
  }, [load])

  /* ─── Order actions (mirror the dashboard) ─────────────────── */

  // Farmer sets/updates the pickup-or-delivery date on an order. When the date
  // is changed on an already-approved order, a reason is passed and stored so
  // the buyer can see why it moved.
  const handleSetFulfillmentDate = async (orderId: string, date: string, reason?: string) => {
    const value = date || null
    setOrders((prev) => prev.map((o) => (o.id === orderId
      ? { ...o, fulfillment_date: value, ...(reason ? { reschedule_reason: reason } : {}) }
      : o)))
    // Date and reason go in ONE authenticated call, so a buyer can never see a
    // new date still carrying the previous reason.
    const r = await fetch(`/api/farmer/orders/${orderId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ fulfillmentDate: value, reason: reason ?? '' }),
    }).catch(() => null)
    if (!r || !r.ok) await load(true)
  }

  // Approving requires a pickup/delivery date; the order then stays as approved
  // until it's picked up / delivered.
  const handleApprove = async (orderId: string, date: string) => {
    if (!date) return
    setProcessingOrderId(orderId)
    // Guard on status='pending': if the buyer cancelled (or the order was
    // declined) since this list loaded, the update matches 0 rows so we never
    // resurrect a cancelled/declined order into 'approved'. Re-sync and tell the
    // farmer instead of silently flipping it back to active.
    const r = await fetch(`/api/farmer/orders/${orderId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ fulfillmentDate: date }),
    }).catch(() => null)
    if (!r || !r.ok) {
      await load(true)
      setProcessingOrderId(null)
      alert(L('This order can no longer be approved — the buyer may have cancelled it.', 'ఈ ఆర్డర్‌ను ఇప్పుడు ఆమోదించలేరు — కొనుగోలుదారు రద్దు చేసి ఉండవచ్చు.'))
      return
    }
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'approved', fulfillment_date: date } : o)),
    )
    setProcessingOrderId(null)
  }

  // Courier / farmer-driven home delivery: the farmer marks it Shipped (trust-
  // based dispatch, no code). Stamps shipped_at; the order stays active until the
  // buyer confirms delivery from their own order page.
  const handleMarkShipped = async (orderId: string) => {
    setProcessingOrderId(orderId)
    try {
      const res = await farmerFetch(`/api/farmer/orders/${orderId}/ship`, { method: 'POST' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) { alert(json.error || L('Could not mark shipped. Please try again.', 'షిప్ చేయడం సాధ్యం కాలేదు. మళ్ళీ ప్రయత్నించండి.')); return }
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, shipped_at: json.shipped_at ?? new Date().toISOString() } : o)))
    } catch (e) {
      if (isFarmerSessionExpired(e)) return
      alert(L('Network error. Please try again.', 'నెట్‌వర్క్ సమస్య. మళ్ళీ ప్రయత్నించండి.'))
    } finally {
      setProcessingOrderId(null)
    }
  }

  // Self-pickup close: farmer types the buyer's 4-digit handover code. The
  // server matches it against the order's handover_otp and stamps collected_at.
  // Returns an error message to show inline under the input, or null on success.
  const handleConfirmPickup = async (orderId: string, otp: string): Promise<string | null> => {
    setProcessingOrderId(orderId)
    try {
      const res = await farmerFetch(`/api/farmer/orders/${orderId}/confirm-pickup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) return json.error || L('Could not confirm pickup. Please try again.', 'తీసుకోబడిందని ధృవీకరించడం సాధ్యం కాలేదు. మళ్ళీ ప్రయత్నించండి.')
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, collected_at: json.collected_at ?? new Date().toISOString() } : o)))
      return null
    } catch (e) {
      if (isFarmerSessionExpired(e)) return null
      return L('Network error. Please try again.', 'నెట్‌వర్క్ సమస్య. మళ్ళీ ప్రయత్నించండి.')
    } finally {
      setProcessingOrderId(null)
    }
  }

  // Farmer-driven delivery close: farmer types the buyer's code at the door.
  // Matches handover_otp on the server and stamps received_at (delivered).
  const handleConfirmDelivery = async (orderId: string, otp: string): Promise<string | null> => {
    setProcessingOrderId(orderId)
    try {
      const res = await farmerFetch(`/api/farmer/orders/${orderId}/deliver`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) return json.error || L('Could not confirm delivery. Please try again.', 'డెలివరీ ధృవీకరించడం సాధ్యం కాలేదు. మళ్ళీ ప్రయత్నించండి.')
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, received_at: json.received_at ?? new Date().toISOString() } : o)))
      return null
    } catch (e) {
      if (isFarmerSessionExpired(e)) return null
      return L('Network error. Please try again.', 'నెట్‌వర్క్ సమస్య. మళ్ళీ ప్రయత్నించండి.')
    } finally {
      setProcessingOrderId(null)
    }
  }

  // Farmer acknowledges a buyer-cancelled order (stamps acknowledged_at).
  const handleAcknowledgeCancel = async (orderId: string) => {
    setProcessingOrderId(orderId)
    try {
      const res = await farmerFetch(`/api/farmer/orders/${orderId}/acknowledge`, { method: 'POST' })
      if (res.ok) {
        setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, acknowledged_at: new Date().toISOString() } : o)))
      } else {
        const json = await res.json().catch(() => ({}))
        alert(json.error || L('Could not update. Please try again.', 'నవీకరించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
      }
    } catch (e) {
      if (isFarmerSessionExpired(e)) return
      alert(L('Network error. Please try again.', 'నెట్‌వర్క్ సమస్య. మళ్ళీ ప్రయత్నించండి.'))
    } finally {
      setProcessingOrderId(null)
    }
  }

  const handleConfirmDecline = async (orderId: string, reason: string) => {
    const declined = decliningOrder
    setProcessingOrderId(orderId)
    try {
      const res = await farmerFetch(`/api/farmer/orders/${orderId}/decline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(json.error || L('Could not decline the order. Please try again.', 'ఆర్డర్ తిరస్కరించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
        return
      }
      const refundInitiated = !!json.refunded || !!json.refundStatus
      // Full amount refunded to the buyer (produce + delivery + platform fee),
      // reported by the decline API. Falls back to total_price only if absent.
      const refundAmount: number | null =
        typeof json.refundAmount === 'number' ? json.refundAmount : (declined?.total_price ?? null)
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: 'declined',
                decline_reason: reason,
                refund_status: refundInitiated ? (json.refundStatus ?? o.refund_status ?? 'initiated') : o.refund_status,
                refund_amount: refundInitiated ? (refundAmount ?? o.refund_amount ?? null) : o.refund_amount,
              }
            : o,
        ),
      )
      setDeclineResult({
        buyerName: declined?.buyer_name ?? null,
        amount: refundInitiated ? refundAmount : null,
        refundInitiated,
        needsCheck: json.refundStatus === 'verify_payment',
      })
      setDecliningOrder(null)
    } catch (e) {
      if (isFarmerSessionExpired(e)) return
      alert(L('Network error. Please try again.', 'నెట్‌వర్క్ సమస్య. మళ్ళీ ప్రయత్నించండి.'))
    } finally {
      setProcessingOrderId(null)
    }
  }

  const handleMarkPaid = async (orderId: string) => {
    setProcessingPaidId(orderId)
    const r = await fetch(`/api/farmer/orders/${orderId}/payment-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ status: 'completed' }),
    }).catch(() => null)
    if (!r || !r.ok) {
      await load(true)
      setProcessingPaidId(null)
      const msg = r ? (await r.json().catch(() => null))?.error : null
      alert(msg ?? L('Could not update. Please try again.', 'నవీకరించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
      return
    }
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, payment_status: 'completed' } : o)))
    setProcessingPaidId(null)
  }

  const handleUpdatePaymentStatus = async (orderId: string, status: 'completed' | 'failed' | 'pending') => {
    setProcessingPaidId(orderId)
    // "Received & Approve" flips status to 'approved'; the route guards it on the
    // order still being pending so a buyer-cancelled order can't be resurrected.
    // A plain payment_status change (failed/pending) is harmless to apply.
    const r = await fetch(`/api/farmer/orders/${orderId}/payment-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ status }),
    }).catch(() => null)
    if (!r || !r.ok) {
      await load(true)
      setProcessingPaidId(null)
      alert(L('This order can no longer be approved — the buyer may have cancelled it.', 'ఈ ఆర్డర్‌ను ఇప్పుడు ఆమోదించలేరు — కొనుగోలుదారు రద్దు చేసి ఉండవచ్చు.'))
      return
    }
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, payment_status: status, ...(status === 'completed' ? { status: 'approved' as const } : {}) } : o,
      ),
    )
    setProcessingPaidId(null)
  }

  /* ─── Filtering ────────────────────────────────────────────── */
  const timeStart = () => {
    if (timeFilter === 'today') {
      const d = new Date()
      d.setHours(0, 0, 0, 0)
      return d.getTime()
    }
    if (timeFilter === 'week') return Date.now() - 7 * 86400000
    if (timeFilter === 'month') return Date.now() - 30 * 86400000
    return 0 // all time
  }

  const reportCount = ordersInReportWindow(orders).length

  // Text search (either language, either script) narrows what the chips,
  // revenue and list below show. Empty query → nothing is filtered.
  const { query, setQuery, matches, vocabulary, searching } = useOrderSearch(orders, farmerOrderIndex)
  const highlightRef = useSearchHighlight(query)

  const start = timeStart()
  const filtered = orders.filter((o) => {
    if (new Date(o.created_at).getTime() < start) return false
    if (!matches(o)) return false
    if (statusFilter === 'all') return true
    return bucketOf(o) === statusFilter
  })

  const revenue = filtered
    .filter((o) => o.status === 'approved')
    .reduce((sum, o) => sum + (o.total_price ?? 0), 0)

  // Per-bucket counts for the chips (respect the active time window).
  const inWindow = orders.filter((o) => new Date(o.created_at).getTime() >= start && matches(o))
  const countFor = (s: StatusFilter) =>
    s === 'all' ? inWindow.length : inWindow.filter((o) => bucketOf(o) === s).length

  const STATUS_CHIPS: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: L('All', 'అన్నీ') },
    { key: 'pending', label: L('Pending', 'పెండింగ్') },
    { key: 'approved', label: L('Approved', 'ఆమోదించారు') },
    { key: 'shipped', label: L('Shipped', 'షిప్ చేశారు') },
    { key: 'completed', label: L('Resolved', 'పరిష్కరించబడింది') },
    { key: 'declined', label: L('Declined', 'తిరస్కరించారు') },
    { key: 'cancelled', label: L('Cancelled', 'రద్దు చేశారు') },
  ]

  const TIME_CHIPS: { key: TimeFilter; label: string }[] = [
    { key: 'today', label: tx.filterToday },
    { key: 'week', label: tx.filterWeek },
    { key: 'month', label: tx.filterMonth },
    { key: 'all', label: L('All time', 'మొత్తం') },
  ]

  return (
    <main className="min-h-screen bg-gg-surface pb-28 text-gg-primary">
      <OrdersHeader title={L('Orders', 'ఆర్డర్లు')} fallback="/farmer/dashboard" />

      <div className="mx-auto max-w-lg space-y-3.5 px-4 pt-4">
        {/* Aggregators: received ↔ bought (2026-11-06). Nothing for farmers. */}
        <AggregatorOrdersTabs active="received" shop />

        {/* Text search — buyer, phone, crop, order no., status; Telugu or
            Telugu typed in English letters. */}
        {!loading && orders.length > 0 && (
          <OrderSearchBox shop value={query} onChange={setQuery} matchCount={filtered.length} vocabulary={vocabulary} />
        )}

        {/* Status filter — scrollable chips with live counts */}
        <div role="group" aria-label={L('Order status', 'ఆర్డర్ స్థితి')} className="-mx-4 flex gap-2 overflow-x-auto px-4 scrollbar-hide">
          {STATUS_CHIPS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={statusFilter === key}
              onClick={() => setStatusFilter(key)}
              className={`min-h-[44px] flex-shrink-0 whitespace-nowrap rounded-full border px-4 text-[14px] font-semibold tabular-nums ${
                statusFilter === key ? 'border-gg-primary bg-gg-primary text-white' : 'border-gg-line bg-white text-gg-primary active:bg-gg-surface-low'
              }`}
            >
              {label} ({countFor(key)})
            </button>
          ))}
        </div>

        {/* Time filter */}
        <div role="group" aria-label={L('Dates', 'తేదీలు')} className="grid grid-cols-4 rounded-xl bg-gg-surface-mid p-1">
          {TIME_CHIPS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={timeFilter === key}
              onClick={() => setTimeFilter(key)}
              className={`min-h-[44px] rounded-lg px-1 text-[13px] leading-tight ${
                timeFilter === key ? 'bg-white font-bold text-gg-primary shadow-sm' : 'font-medium text-gg-muted active:bg-gg-surface-low'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Revenue of the orders below + the report, where the farmer can then
            download the PDF. */}
        {!loading && (
          <div className={revenue > 0 ? `${SELLER_CARD} flex items-center justify-between gap-3` : 'flex justify-end'}>
            {revenue > 0 && (
              <div className="min-w-0">
                <p className={SELLER_NOTE}>{tx.totalRevenue}</p>
                <p className="gg-serif mt-0.5 text-[26px] font-semibold leading-tight tabular-nums">{rupees(revenue)}</p>
              </div>
            )}
            <button type="button" onClick={() => setShowReport(true)} disabled={reportCount === 0} className={`${BTN_OUTLINE} flex-shrink-0`}>
              <ReceiptIcon /> {L('View report', 'రిపోర్ట్ చూడండి')}
            </button>
          </div>
        )}

        {/* Order list */}
        {loading ? (
          <OrderLoading />
        ) : filtered.length === 0 ? (
          <OrderNotice
            icon={<BoxIcon />}
            title={searching
              ? L('No orders match your search', 'మీ వెతుకుటకు సరిపోయే ఆర్డర్లు లేవు')
              : L('No orders here', 'ఇక్కడ ఆర్డర్లు లేవు')}
          >
            {searching && (
              <button type="button" onClick={() => setQuery('')} className={ORDER_PLAIN}>{L('Clear search', 'వెతుకుట తీసివేయండి')}</button>
            )}
          </OrderNotice>
        ) : (
          <div ref={highlightRef} className="space-y-3">
            {filtered.map((order) =>
              isActionable(order) ? (
                <OrderCard
                  key={order.id}
                  order={order}
                  processing={processingOrderId === order.id}
                  processingPaid={processingPaidId === order.id}
                  onApprove={(date) => handleApprove(order.id, date)}
                  onDecline={() => setDecliningOrder(order)}
                  onAcknowledge={() => handleAcknowledgeCancel(order.id)}
                  onMarkPaid={() => handleMarkPaid(order.id)}
                  onUpdatePaymentStatus={(s) => handleUpdatePaymentStatus(order.id, s)}
                  onSetFulfillmentDate={(d, reason) => handleSetFulfillmentDate(order.id, d, reason)}
                  onMarkShipped={() => handleMarkShipped(order.id)}
                  onConfirmPickup={(otp) => handleConfirmPickup(order.id, otp)}
                  onConfirmDelivery={(otp) => handleConfirmDelivery(order.id, otp)}
                  onResolved={(fields) => setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...fields } : o)))}
                />
              ) : (
                <HistoryCard
                  key={order.id}
                  order={order}
                />
              ),
            )}
          </div>
        )}
      </div>

      {/* Decline reason sheet */}
      {decliningOrder && (
        <DeclineReasonSheet
          order={decliningOrder}
          processing={processingOrderId === decliningOrder.id}
          onCancel={() => setDecliningOrder(null)}
          onConfirm={(reason) => handleConfirmDecline(decliningOrder.id, reason)}
        />
      )}

      {/* Refund confirmation after declining */}
      {declineResult && (
        <DeclineSuccessSheet result={declineResult} onClose={() => setDeclineResult(null)} />
      )}

      {/* Orders report (view → download PDF) */}
      {showReport && (
        <OrderReportSheet
          orders={orders}
          farmerName={farmerName}
          onClose={() => setShowReport(false)}
        />
      )}
    </main>
  )
}

export default function OrdersPage() {
  return (
    <Suspense fallback={null}>
      <OrdersPageInner />
    </Suspense>
  )
}

/* ─── Read-only history card (terminal orders) ─────────────────── */
function HistoryCard({ order }: { order: Order }) {
  const { tx, L } = useLang()
  const isApproved = order.status === 'approved'
  const isCancelled = order.status === 'cancelled'
  const isDelivery = order.delivery_type === 'home_delivery'
  const isCourier = order.delivery_type === 'courier'

  const stamp = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''

  // Completion line for an approved order: the final milestone + its date.
  const isShippedFlow = isCourier || isDelivery
  const completion = !isApproved ? null
    // Closed with "Mark as resolved" rather than the buyer's code — say so.
    : order.farmer_resolved_at
      ? `${L('✓ Marked resolved by you', '✓ మీరు పూర్తయినట్లు గుర్తించారు')} · ${stamp(order.farmer_resolved_at)}`
    : isShippedFlow
      ? order.received_at
        ? `${L('✓ Received', '✓ అందుకున్నారు')} · ${stamp(order.received_at)}`
        : order.shipped_at
          ? `${L('Shipped', 'షిప్ చేశారు')} · ${stamp(order.shipped_at)}`
          : null
      : order.collected_at
        ? `${L('✓ Picked up', '✓ తీసుకువెళ్ళారు')} · ${stamp(order.collected_at)}`
        : null

  return (
    <article className={`${SELLER_CARD} space-y-3`}>
      <OrderSummary
        order={order}
        when={stamp(order.created_at)}
        struck={!isApproved}
        status={isApproved
          ? <OrderTag tone="ok">{L('Resolved', 'పరిష్కరించబడింది')}</OrderTag>
          : isCancelled
            ? <OrderTag tone="plain">{L('Cancelled by buyer', 'కొనుగోలుదారు రద్దు చేశారు')}</OrderTag>
            : <OrderTag tone="bad">{L('Declined', 'తిరస్కరించారు')}</OrderTag>}
      >
        {/* Completion status + date (picked up / shipped / received). */}
        {completion && <p className="text-[14px] font-semibold leading-snug text-gg-success">{completion}</p>}
      </OrderSummary>

      {/* Approved (resolved) orders: the pickup/delivery date is shown
          read-only. The order is done, so there's nothing left to reschedule. */}
      {isApproved && order.fulfillment_date && (
        <OrderLine icon={<CalendarIcon />}>
          {isDelivery ? tx.deliveryDateLabel : tx.pickupDateLabel}:{' '}
          <span className="font-semibold">
            {new Date(order.fulfillment_date).toLocaleString('en-IN', {
              day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
            })}
          </span>
        </OrderLine>
      )}

      {/* Declined orders: show the reason and the refund status to the farmer */}
      {!isApproved && order.decline_reason && (
        <p className="text-[14px] leading-snug text-gg-muted">
          <span className="font-semibold text-gg-primary">{L('Reason:', 'కారణం:')}</span> {order.decline_reason}
        </p>
      )}
      {!isApproved && (order.refund_status || (order.refund_amount ?? 0) > 0) && (
        <OrderBox tone="ok" title={L('Refund initiated to customer', 'కస్టమర్‌కు రీఫండ్ ప్రారంభమైంది')}>
          {rupees(order.refund_amount ?? order.total_price ?? 0)} · {L('reflects in 3–5 business days', '3–5 పని దినాలలో జమ అవుతుంది')}
          {order.refunded_at && (
            <> · {new Date(order.refunded_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</>
          )}
        </OrderBox>
      )}

      <div className="flex">
        <OrderLinkButton href={`/farmer/dashboard/orders/${order.id}`}>{L('Full details', 'పూర్తి వివరాలు')}</OrderLinkButton>
      </div>
    </article>
  )
}
