'use client'

import WholesaleOrderBadge from '@/components/WholesaleOrderBadge'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import LanguageToggle from '@/components/LanguageToggle'
import { useLang } from '@/lib/LanguageContext'
import { localizeName } from '@/lib/localizeName'
import { isGatewayMethod, isOrderPaid, isPaymentClaimed, refundStatusLabel, VERIFY_PAYMENT } from '@/lib/payment'
import { canPayNow } from '@/lib/payPending'
import PayNowButton from '@/components/consumer/PayNowButton'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import { supabase } from '@/lib/supabase'
import { formatQty } from '@/lib/saleStep'
import ComplaintModal from '@/components/consumer/ComplaintModal'
import ProduceReviewBox, { type MyReview } from '@/components/consumer/ProduceReviewBox'
import { canBuyerCancel } from '@/components/consumer/OrderCard'
import { canGiveFeedback, isOrderCompleted } from '@/lib/orderFeedback'
import BackButton from '@/components/BackButton'

type DeliveryStatus = 'unassigned' | 'assigned' | 'picked_up' | 'out_for_delivery' | 'delivered'

type Order = {
  id: string
  order_code: string | null
  produce_name: string | null
  produce_listing_id?: string | null
  my_review?: MyReview | null
  quantity: number | null
  unit: string | null
  total_price: number | null
  platform_fee: number | null
  delivery_fee: number | null
  pickup_location: string | null
  pickup_phone?: string | null
  pickup_location_phone?: string | null
  status: 'pending' | 'approved' | 'declined' | 'cancelled'
  payment_method: string | null
  payment_method_detail?: string | null
  payment_status: string | null
  paid_at?: string | null
  confirmed_at?: string | null
  cashfree_payment_id?: string | null
  razorpay_payment_id: string | null
  refund_status: string | null
  refund_id: string | null
  refund_amount: number | null
  refunded_at: string | null
  decline_reason: string | null
  payment_proof_path: string | null
  created_at: string
  farmer_id: string
  farmer?: {
    name: string
    slug: string
    village: string
    phone: string | null
    upi_id: string | null
  } | null
  delivery_type?: 'self_pickup' | 'home_delivery' | 'courier' | null
  delivery_status?: DeliveryStatus | null
  delivery_address?: string | null
  delivery_city?: string | null
  delivery_landmark?: string | null
  delivery_pincode?: string | null
  delivery_alt_phone?: string | null
  handover_otp?: string | null
  assigned_at?: string | null
  picked_up_at?: string | null
  out_for_delivery_at?: string | null
  delivered_at?: string | null
  collected_at?: string | null
  shipped_at?: string | null
  received_at?: string | null
  // The farmer closed it ("Mark as resolved") because no handover code was
  // given — the closing column is stamped too (src/lib/farmerResolve.ts).
  farmer_resolved_at?: string | null
  // 'wholesale' for a "Buy wholesale" line (src/lib/orderType.ts).
  order_type?: 'retail' | 'wholesale' | null
  fulfillment_date?: string | null
  // Reason the farmer gave when they moved the pickup/delivery date after
  // approving — shown to the buyer so a date change is never silent.
  reschedule_reason?: string | null
  rescheduled_at?: string | null
  rider?: { id: string; name: string | null; phone: string } | null
}

// Online payments go through Cashfree (payment_method 'cashfree'; 'razorpay'
// before 2026-09-18; some legacy orders use 'upi'). The real instrument the buyer used — PhonePe /
// Google Pay / UPI / Card — is resolved into payment_method_detail after the
// payment is verified. Never surface the gateway name to the buyer.
function isOnlinePayment(method: string | null | undefined): boolean {
  return isGatewayMethod(method) || method === 'upi'
}

export default function OrderDetailsPage() {
  const params = useParams<{ id: string }>()
  const id = typeof params?.id === 'string' ? params.id : ''
  const { state, openAuth } = useConsumerAuth()
  const { tx, L, lang } = useLang()
  const [order, setOrder] = useState<Order | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [proofUrl, setProofUrl] = useState<string | null>(null)
  const [proofLoading, setProofLoading] = useState(false)
  const [showReceipt, setShowReceipt] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [showCancel, setShowCancel] = useState(false)
  const [showComplaint, setShowComplaint] = useState(false)

  // Buyer may cancel any time before the order is shipped or handed over
  // (pending or approved-and-awaiting). Shared rule with the card + cancel API.
  const canCancel = !!order && canBuyerCancel(order)

  // A home delivery is rider-driven once a rider is assigned (or its delivery
  // status moved past 'unassigned'). Those keep the rider tracking panel;
  // home deliveries with no rider are farmer-shipped (Shipped → Received).
  const riderAssigned = !!order
    && order.delivery_type === 'home_delivery'
    && (!!order.rider || (order.delivery_status != null && order.delivery_status !== 'unassigned'))

  // The buyer no longer self-confirms delivery. For every farmer-fulfilled type
  // the farmer (or rider) closes the order by entering the buyer's handover code
  // at the door / at the farm. The buyer just shows their code.

  // After Pay Now: read the order again so it shows Paid.
  const refetchOrder = () => {
    if (!id) return
    fetch(`/api/consumer/orders/${id}`, { credentials: 'same-origin' })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}))
        if (r.ok && json.order) setOrder(json.order as Order)
      })
      .catch(() => {})
  }

  const handleCancel = async (reason: string) => {
    if (!order) return
    setCancelling(true)
    try {
      const res = await fetch(`/api/consumer/orders/${order.id}/cancel`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) { alert(json.error || L('Could not cancel the order.', 'ఆర్డర్ రద్దు చేయలేకపోయాం.')); return }
      setShowCancel(false)
      // Refresh the order so status + any refund show up.
      const r = await fetch(`/api/consumer/orders/${order.id}`, { credentials: 'same-origin' })
      const fresh = await r.json().catch(() => ({}))
      if (r.ok && fresh.order) setOrder(fresh.order as Order)
    } catch {
      alert(L('Network error. Please try again.', 'నెట్‌వర్క్ సమస్య. మళ్ళీ ప్రయత్నించండి.'))
    } finally {
      setCancelling(false)
    }
  }

  useEffect(() => {
    if (state.status !== 'authenticated' || !id) {
      if (state.status === 'anonymous') setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError('')
    fetch(`/api/consumer/orders/${id}`, { credentials: 'same-origin' })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}))
        if (cancelled) return
        if (!r.ok) {
          setError(json?.error ?? L('Could not load order.', 'ఆర్డర్ లోడ్ కాలేదు.'))
          setLoading(false)
          return
        }
        setOrder(json.order as Order)
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setError(L('Network error. Please try again.', 'నెట్‌వర్క్ లోపం. మళ్ళీ ప్రయత్నించండి.'))
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [id, state.status])

  // The order is "done" once it reaches a terminal state — live polling stops
  // there so we're not hitting the API for an order that can't change anymore.
  const orderDone = !!order && (
    order.status === 'declined'
    || order.status === 'cancelled'
    || !!order.received_at
    || !!order.collected_at
    || order.delivery_status === 'delivered'
  )
  const orderActive = !!order && !orderDone && (order.status === 'pending' || order.status === 'approved')

  // Live tracking. While the order screen is open and the order is still active,
  // re-fetch every 5s so a farmer/rider action (Shipped, Picked Up, Out for
  // delivery…) advances the on-screen timeline almost immediately — and
  // re-fetch the moment the buyer brings the tab back into focus. The fetch goes
  // through the same secure, ownership-checked API route as the first load; no
  // notifications, just the tracker updating itself on screen.
  useEffect(() => {
    if (!orderActive || !id || state.status !== 'authenticated') return

    const silentRefresh = () => {
      fetch(`/api/consumer/orders/${id}`, { credentials: 'same-origin' })
        .then(async (r) => {
          if (!r.ok) return
          const json = await r.json().catch(() => ({}))
          if (json.order) setOrder(json.order as Order)
        })
        .catch(() => {})
    }

    // Realtime carries the instant updates now, so this poll is just a fallback
    // for when the websocket drops on spotty 4G — a slower 15s is plenty.
    const timer = setInterval(() => { if (document.visibilityState === 'visible') silentRefresh() }, 15000)
    const onVisible = () => { if (document.visibilityState === 'visible') silentRefresh() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', silentRefresh)

    // Live tracking: push status changes to this exact order instantly, no wait.
    const channel = supabase
      .channel(`consumer_order_${id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
        () => { silentRefresh() },
      )
      .subscribe()

    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', silentRefresh)
      supabase.removeChannel(channel)
    }
  }, [orderActive, id, state.status])

  // Resolve a fresh signed URL for the payment screenshot
  useEffect(() => {
    if (!order?.payment_proof_path) { setProofUrl(null); return }
    let cancelled = false
    setProofLoading(true)
    fetch(`/api/orders/${order.id}/proof`, { credentials: 'same-origin' })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}))
        if (cancelled) return
        setProofUrl(typeof json?.url === 'string' ? json.url : null)
        setProofLoading(false)
      })
      .catch(() => { if (!cancelled) setProofLoading(false) })
    return () => { cancelled = true }
  }, [order?.id, order?.payment_proof_path])

  const statusColor = (s: string) =>
    s === 'approved' ? 'bg-green-100 text-green-800'
      : s === 'declined' ? 'bg-red-100 text-red-700'
      : s === 'cancelled' ? 'bg-gray-200 text-gray-700'
      : 'bg-amber-100 text-amber-800'

  const statusLabel = (s: string) =>
    s === 'approved' ? tx.statusConfirmed
      : s === 'declined' ? tx.statusDeclined
      : s === 'cancelled' ? tx.statusCancelled
      : tx.statusPending

  const paymentLabel = (o: Order) => {
    if (o.payment_method === 'cod') return L('Cash on Delivery', 'నగదు చెల్లింపు')
    if (isOnlinePayment(o.payment_method)) {
      // Show the real method (PhonePe / Google Pay / UPI…) once we know it,
      // instead of the gateway name. Falls back to "UPI" before it resolves.
      const m = o.payment_method_detail || 'UPI'
      if (isOrderPaid(o.payment_status)) return `${m} ✓ Paid`
      if (isPaymentClaimed(o.payment_status))
        return `${m} ⏳ Awaiting farmer confirmation`
      if (o.payment_status === 'failed') return `${m} ✕ Not received`
      return L('Payment Pending', 'చెల్లింపు పెండింగ్')
    }
    return o.payment_method ?? '—'
  }

  const orderDate = order
    ? new Date(order.created_at).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
      })
    : ''
  const orderTime = order
    ? new Date(order.created_at).toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit',
      })
    : ''

  const whatsappHref = order?.farmer?.phone && order?.produce_name
    ? `https://wa.me/91${order.farmer.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
        `Hello ${order.farmer.name} anna, regarding my order of ${order.produce_name} on ${orderDate}.`,
      )}`
    : null

  return (
    <main className="min-h-screen bg-gray-50 pb-16">
      <div className="bg-green-900 px-4 pt-6 pb-10">
        <div className="flex items-center justify-between mb-4">
          <BackButton fallback="/consumer/orders" />
          <LanguageToggle />
        </div>
        <h1 className="text-white text-xl font-extrabold leading-tight">
          {L('Order details', 'ఆర్డర్ వివరాలు')}
        </h1>
      </div>

      <div className="px-4 -mt-5 space-y-4 max-w-lg mx-auto">
        {state.status === 'anonymous' ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-6 text-center space-y-4">
            <div className="text-5xl">🔒</div>
            <p className="font-bold text-gray-900">{L('Log in to view this order', 'ఈ ఆర్డర్ చూడటానికి లాగిన్ అవ్వండి')}</p>
            <button
              onClick={openAuth}
              className="w-full bg-green-700 text-white font-bold py-3.5 rounded-xl text-sm active:bg-green-800"
            >
              {L('Log in', 'లాగిన్')}
            </button>
          </div>
        ) : loading ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-6 text-center text-sm text-gray-500">
            {L('Loading...', 'లోడ్ అవుతోంది')}
          </div>
        ) : error ? (
          <div className="bg-white rounded-2xl border border-red-100 p-6 text-sm text-red-600">{error}</div>
        ) : !order ? null : (
          <>
            {/* Status + payment summary */}
            <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{L('Order', 'ఆర్డర్')}</p>
                  {order.order_code && (
                    <p className="text-[11px] font-mono font-semibold text-gray-400">{order.order_code}</p>
                  )}
                  <p className="text-base font-extrabold text-gray-900 leading-tight">
                    {localizeName(order.produce_name, lang) || '—'}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {formatQty(order.quantity)} {order.unit || 'kg'}
                    {order.total_price ? ` · ₹${order.total_price}` : ''}
                  </p>
                  <div className="mt-1.5"><WholesaleOrderBadge order={order} audience="buyer" note /></div>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${statusColor(order.status)}`}>
                  {statusLabel(order.status)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-gray-100 mt-3">
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase">{L('Placed', 'నమోదైంది')}</p>
                  <p className="text-xs font-semibold text-gray-700">{orderDate}</p>
                  <p className="text-[11px] text-gray-500">{orderTime}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase">{L('Payment', 'చెల్లింపు')}</p>
                  <p className="text-xs font-semibold text-gray-700">{paymentLabel(order)}</p>
                </div>
              </div>

              {/* Price breakdown — shown on EVERY order: item amount, platform
                  fee collected (per-order orders.platform_fee stamp; ₹0 when no
                  fee applied), the total, and a one-line refund summary (the
                  full refund timeline lives in RefundPanel). */}
              <div className="pt-2 border-t border-gray-100 mt-1 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-500">{L('Farmer Price', 'రైతు ధర')}</span>
                  <span className="font-semibold text-gray-900">₹{order.total_price ?? 0}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-500">{L('Platform fee collected', 'వసూలు చేసిన ప్లాట్‌ఫామ్ ఫీజు')}</span>
                  <span className="font-semibold text-gray-900">₹{Number(order.platform_fee) || 0}</span>
                </div>
                {(Number(order.delivery_fee) || 0) > 0 && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-500">{L('Delivery charge', 'డెలివరీ ఛార్జ్')}</span>
                    <span className="font-semibold text-gray-900">₹{Number(order.delivery_fee) || 0}</span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1 border-t border-gray-100">
                  <span className="text-sm font-bold text-gray-900">
                    {isOrderPaid(order.payment_status) ? L('Total paid', 'మొత్తం చెల్లించారు') : L('Total', 'మొత్తం')}
                  </span>
                  <span className="text-sm font-extrabold text-green-700">
                    ₹{(Number(order.total_price) || 0) + (Number(order.platform_fee) || 0) + (Number(order.delivery_fee) || 0)}
                  </span>
                </div>
                {order.refund_status && order.refund_status !== 'failed' && (
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-gray-100">
                    <span className="text-gray-500">
                      {L(refundStatusLabel(order.refund_status).en, refundStatusLabel(order.refund_status).te)}
                    </span>
                    <span className="font-semibold text-purple-700">₹{order.refund_amount ?? order.total_price ?? 0}</span>
                  </div>
                )}
                {order.refund_status === 'failed' && (
                  <div className="pt-1 border-t border-gray-100">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-red-600 font-semibold">⚠️ {L('Refund pending (manual)', 'రీఫండ్ పెండింగ్ (మాన్యువల్)')}</span>
                      <span className="font-semibold text-red-600">₹{order.refund_amount ?? order.total_price ?? 0}</span>
                    </div>
                    <p className="text-[11px] text-gray-400 leading-snug mt-0.5">
                      {L('The automatic refund could not be processed. Our team will refund you manually within a few days.', 'ఆటోమేటిక్ రీఫండ్ జరగలేదు. మా బృందం కొన్ని రోజుల్లో మాన్యువల్‌గా రీఫండ్ చేస్తుంది.')}
                    </p>
                  </div>
                )}
                {(order.status === 'cancelled' || order.status === 'declined')
                  && !order.refund_status
                  && !isOrderPaid(order.payment_status) && (
                  <p className="text-[11px] text-gray-400 leading-snug pt-1 border-t border-gray-100">
                    {L('No payment was made for this order, so there is nothing to refund.', 'ఈ ఆర్డర్‌కు చెల్లింపు జరగలేదు, కాబట్టి రీఫండ్ అవసరం లేదు.')}
                  </p>
                )}
              </div>

              {(order.pickup_location || order.pickup_phone || order.pickup_location_phone) && (
                <div className="pt-1 border-t border-gray-100 mt-1">
                  <p className="text-[10px] font-bold text-gray-400 uppercase">{L('Pickup', 'పికప్')}</p>
                  {order.pickup_location && (
                    <p className="text-xs font-semibold text-gray-700">📍 {order.pickup_location}</p>
                  )}
                  {/* The number to call AT the point — tappable, because this is
                      the screen the buyer opens when they are standing there. */}
                  {order.pickup_location_phone && (
                    <p className="text-xs text-gray-700">
                      📞 <a href={`tel:${order.pickup_location_phone}`} className="text-blue-700 underline font-semibold">
                        +91 {order.pickup_location_phone}
                      </a>
                    </p>
                  )}
                  {/* Echo back the number they left, so they can check it before
                      the farmer tries to call it. */}
                  {order.pickup_phone && (
                    <p className="text-xs text-gray-600">📞 +91 {order.pickup_phone}</p>
                  )}
                </div>
              )}

              {/* Pay Now — online payment still pending or failed (2026-11-13). */}
              {canPayNow(order) && (
                <div className="mt-3">
                  <PayNowButton orderId={order.id} onPaid={refetchOrder} />
                </div>
              )}

              {isOrderPaid(order.payment_status) && (
                <button
                  onClick={() => setShowReceipt(true)}
                  className="mt-3 w-full border border-green-600 text-green-700 font-bold py-2.5 rounded-xl text-sm active:bg-green-50"
                >
                  🧾 {L('View receipt', 'రసీదు చూడండి')}
                </button>
              )}

              {canCancel && (
                <button
                  onClick={() => setShowCancel(true)}
                  disabled={cancelling}
                  className="mt-2 w-full border border-red-300 text-red-600 font-bold py-2.5 rounded-xl text-sm active:bg-red-50 disabled:opacity-50"
                >
                  {cancelling ? L('Cancelling...', 'రద్దు చేస్తోంది...') : L('✕ Cancel order', 'ఆర్డర్ రద్దు')}
                </button>
              )}

            </div>

            {/* Pickup / Delivery date the farmer scheduled for this order. */}
            {order.fulfillment_date && order.status !== 'declined' && order.status !== 'cancelled' && (
              <div className="bg-green-50 border border-green-200 rounded-2xl p-4 flex items-center gap-3">
                <span className="text-2xl">📅</span>
                <div>
                  <p className="text-[10px] font-bold text-green-700 uppercase tracking-wide">
                    {order.delivery_type === 'home_delivery'
                      ? L('Delivery date & time', 'డెలివరీ తేదీ & సమయం')
                      : L('Pickup date & time', 'పికప్ తేదీ & సమయం')}
                  </p>
                  <p className="text-sm font-extrabold text-green-900 mt-0.5">
                    {new Date(order.fulfillment_date).toLocaleString('en-IN', {
                      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
                      hour: '2-digit', minute: '2-digit',
                    })}
                  </p>
                  {order.reschedule_reason && (
                    <p className="text-[11px] text-amber-700 mt-1 leading-snug">
                      ⚠️ {L('Date changed by farmer', 'రైతు తేదీ మార్చారు')}: {order.reschedule_reason}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Rider tracking + handover OTP — only for rider-driven home
                deliveries (a rider is assigned). Hidden once the order is
                declined or cancelled — there's no delivery to track. */}
            {riderAssigned && order.status !== 'declined' && order.status !== 'cancelled' && (
              <DeliveryPanel order={order} />
            )}

            {/* Status timeline for everything else: self-pickup, courier, and
                farmer-shipped home deliveries (Shipped → Received). Hidden for a
                declined/cancelled order — that timeline never happened. */}
            {!riderAssigned && order.status !== 'declined' && order.status !== 'cancelled' && (
              <OrderStatusPanel order={order} />
            )}

            {/* Rate the produce — offered in every order status. Only a
                completed order's rating is public; the rest stays private. */}
            {canGiveFeedback(order) && (
              <ProduceReviewBox
                orderId={order.id}
                produceName={order.produce_name ? localizeName(order.produce_name, lang) : L('this harvest', 'ఈ కోత')}
                completed={isOrderCompleted(order)}
                existing={order.my_review ?? null}
              />
            )}

            {/* Decline reason */}
            {order.status === 'declined' && order.decline_reason && (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
                <p className="text-xs font-bold text-red-700 uppercase tracking-wide">{L('Decline reason', 'కారణం')}</p>
                <p className="text-sm text-red-800 mt-1 leading-snug">{order.decline_reason}</p>
              </div>
            )}

            {/* Cancelled banner + reason */}
            {order.status === 'cancelled' && (
              <div className="bg-gray-100 border border-gray-200 rounded-2xl p-4">
                <p className="text-sm font-extrabold text-gray-700">{L('✕ Order cancelled', '✕ ఆర్డర్ రద్దు అయింది')}</p>
                {order.decline_reason && (
                  <>
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mt-2">{L('Reason', 'కారణం')}</p>
                    <p className="text-sm text-gray-700 mt-0.5 leading-snug">{order.decline_reason}</p>
                  </>
                )}
              </div>
            )}

            {/* Refund status — shown whenever a refund exists for this order */}
            {order.refund_status && <RefundPanel order={order} />}

            {/* Payment screenshot */}
            {order.payment_method === 'upi' && (
              <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">
                  {L('Payment screenshot', 'చెల్లింపు స్క్రీన్‌షాట్')}
                </p>
                {!order.payment_proof_path ? (
                  <p className="text-xs text-gray-500">{L('No screenshot uploaded yet.', 'ఇంకా స్క్రీన్‌షాట్ అప్‌లోడ్ కాలేదు.')}</p>
                ) : proofLoading ? (
                  <p className="text-xs text-gray-500">{L('Loading...', 'లోడ్ అవుతోంది...')}</p>
                ) : proofUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={proofUrl}
                    alt={L('Payment screenshot', 'చెల్లింపు స్క్రీన్‌షాట్')}
                    className="w-full max-h-96 object-contain rounded-xl border border-gray-200 bg-gray-50"
                  />
                ) : (
                  <p className="text-xs text-red-600">{L('Could not load screenshot. Please refresh.', 'స్క్రీన్‌షాట్ లోడ్ కాలేదు. రిఫ్రెష్ చేయండి.')}</p>
                )}
              </div>
            )}

            {/* Farmer details */}
            {order.farmer && (
              <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">
                  {L('Farmer', 'రైతు')}
                </p>
                <div>
                  <p className="text-base font-extrabold text-gray-900 leading-tight">🧑‍🌾 {order.farmer.name}</p>
                  <p className="text-xs text-gray-500 mt-0.5">📍 {order.farmer.village}</p>
                </div>
                <Link
                  href={`/farmer/${order.farmer.slug}`}
                  className="block text-center text-sm font-bold text-green-700 underline"
                >
                  {L('View farm profile', 'రైతు ప్రొఫైల్ చూడండి ↗')}
                </Link>
                {whatsappHref && (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full bg-green-600 text-white font-bold py-3.5 rounded-xl text-sm active:bg-green-700 flex items-center justify-center gap-2"
                  >
                    💬 {L('Contact Farmer', 'రైతును సంప్రదించు')}
                  </a>
                )}
              </div>
            )}

            {/* Report a problem — pins the complaint to this order automatically */}
            <button
              onClick={() => setShowComplaint(true)}
              className="w-full border border-gray-300 text-gray-700 font-bold py-3 rounded-xl text-sm active:bg-gray-50"
            >
              🛟 {L('Report a problem', 'సమస్యను నివేదించండి')}
            </button>
          </>
        )}
      </div>

      {showReceipt && order && (
        <ReceiptOverlay order={order} onClose={() => setShowReceipt(false)} />
      )}

      {showComplaint && order && (
        <ComplaintModal
          presetOrderCode={order.order_code}
          onClose={() => setShowComplaint(false)}
          onCreated={() => setShowComplaint(false)}
        />
      )}

      {showCancel && order && (
        <CancelModal
          order={order}
          cancelling={cancelling}
          onClose={() => setShowCancel(false)}
          onConfirm={handleCancel}
        />
      )}
    </main>
  )
}

// Lets the buyer pick / type a reason before cancelling. The reason is stored on
// the order and shown to the farmer, so they understand why it fell through.
function CancelModal({
  order,
  cancelling,
  onClose,
  onConfirm,
}: {
  order: Order
  cancelling: boolean
  onClose: () => void
  onConfirm: (reason: string) => void
}) {
  const { L } = useLang()
  const presets = [
    L('Ordered by mistake', 'పొరపాటున ఆర్డర్ చేశాను'),
    L('Found it cheaper elsewhere', 'వేరే చోట చౌకగా దొరికింది'),
    L('No longer needed', 'ఇప్పుడు అవసరం లేదు'),
    L('Delivery / pickup takes too long', 'డెలివరీ / పికప్ చాలా ఆలస్యం'),
  ]
  const [reason, setReason] = useState('')

  // Refund preview, shown BEFORE the buyer confirms. A buyer cancel refunds the
  // produce price only (= total_price) and WITHHOLDS the platform fee. Mirrors
  // the cancel API and the shared CancelOrderModal on the orders list.
  const wasPaid = isOrderPaid(order.payment_status) || isPaymentClaimed(order.payment_status)
  const refundAmount = Math.max(0, Number(order.total_price) || 0)
  const platformFeeWithheld = Math.max(0, Number(order.platform_fee) || 0)

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-4">
        <div>
          <p className="text-base font-extrabold text-gray-900">{L('Cancel order', 'ఆర్డర్ రద్దు')}</p>
          <p className="text-xs text-gray-500 mt-1 leading-snug">
            {L('Please tell the farmer why. If you have already paid, you will be refunded automatically.', 'రైతుకు కారణం చెప్పండి. మీరు ఇప్పటికే చెల్లించి ఉంటే, డబ్బు ఆటోమేటిక్‌గా తిరిగి వస్తుంది.')}
          </p>
        </div>

        {/* "Are you sure?" warning — cancelling can't be undone. */}
        <div className="bg-amber-50 border border-amber-300 rounded-xl px-3 py-2.5">
          <p className="text-xs font-bold text-amber-800 leading-snug">
            ⚠️ {L('Are you sure you want to cancel this order? This cannot be undone.', 'మీరు ఖచ్చితంగా ఈ ఆర్డర్‌ను రద్దు చేయాలనుకుంటున్నారా? దీన్ని తిరిగి మార్చలేరు.')}
          </p>
        </div>

        {/* Refund preview — what the buyer will get back if they go ahead. */}
        {wasPaid && (
          <div className="bg-green-50 border border-green-200 rounded-2xl px-4 py-3 space-y-1">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-700 font-semibold">{L('You will be refunded', 'మీకు తిరిగి వచ్చేది')}</span>
              <span className="font-extrabold text-green-800">₹{refundAmount}</span>
            </div>
            {platformFeeWithheld > 0 && (
              <>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-500">{L('Platform fee (not refunded)', 'ప్లాట్‌ఫామ్ ఫీజు (తిరిగి ఇవ్వబడదు)')}</span>
                  <span className="font-bold text-red-600">₹{platformFeeWithheld}</span>
                </div>
                <p className="text-[11px] text-gray-400 leading-snug pt-0.5">
                  {L('Since you are cancelling, the platform fee covers the payment & service cost and is not refunded.', 'మీరు రద్దు చేస్తున్నందున, ప్లాట్‌ఫామ్ ఫీజు చెల్లింపు, సేవా ఖర్చును కవర్ చేస్తుంది, తిరిగి ఇవ్వబడదు.')}
                </p>
              </>
            )}
            <p className="text-[11px] text-gray-400 leading-snug pt-0.5">
              {L('The refund reaches your account in 3–5 business days.', 'రీఫండ్ 3–5 పని దినాలలో మీ ఖాతాకు జమ అవుతుంది.')}
            </p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setReason(p)}
              className={`text-[11px] font-semibold px-3 py-1.5 rounded-full border ${
                reason === p
                  ? 'bg-green-700 text-white border-green-700'
                  : 'bg-gray-50 text-gray-700 border-gray-200 active:bg-gray-100'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          maxLength={300}
          placeholder={L('Reason (optional)', 'కారణం (ఐచ్ఛికం)')}
          className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-green-500 focus:outline-none resize-none"
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={onClose}
            disabled={cancelling}
            className="border border-gray-300 text-gray-700 font-bold py-3 rounded-xl text-sm active:bg-gray-50 disabled:opacity-50"
          >
            {L('Keep order', 'ఆర్డర్ ఉంచు')}
          </button>
          <button
            onClick={() => onConfirm(reason.trim())}
            disabled={cancelling}
            className="bg-red-600 text-white font-bold py-3 rounded-xl text-sm active:bg-red-700 disabled:opacity-50"
          >
            {cancelling ? L('Cancelling...', 'రద్దు...') : L('Cancel order', 'రద్దు చేయి')}
          </button>
        </div>
      </div>
    </div>
  )
}

// Printable payment receipt. Shown as an overlay; the print stylesheet hides
// everything except .yff-receipt so "Print / Save as PDF" produces a clean
// one-page receipt on both phones and laptops.
function ReceiptOverlay({ order, onClose }: { order: Order; onClose: () => void }) {
  const { lang, L } = useLang()
  const placed = new Date(order.created_at).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
  const paymentRef = order.cashfree_payment_id || order.razorpay_payment_id || order.order_code || order.id
  // Platform fee the buyer paid for this order (stamped per row); the true
  // total paid = item price + platform fee.
  const platformFeePaid = Math.max(0, Number(order.platform_fee) || 0)
  const totalPaid = (Number(order.total_price) || 0) + platformFeePaid

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <style>{`@media print {
        body * { visibility: hidden !important; }
        .yff-receipt, .yff-receipt * { visibility: visible !important; }
        .yff-receipt { position: absolute; left: 0; top: 0; width: 100%; box-shadow: none !important; }
        .yff-no-print { display: none !important; }
      }`}</style>

      <div className="yff-receipt bg-white rounded-2xl w-full max-w-sm p-6 my-auto">
        <div className="text-center border-b border-dashed border-gray-300 pb-3">
          <p className="text-lg font-extrabold text-green-700">YourFamilyFarmer</p>
          <p className="text-[11px] text-gray-500">{L('Payment Receipt', 'చెల్లింపు రసీదు')}</p>
        </div>

        <div className="py-3 space-y-1.5 text-xs">
          <div className="flex justify-between"><span className="text-gray-500">{L('Order ID', 'ఆర్డర్ ID')}</span><span className="font-mono font-bold text-gray-900">{order.order_code || order.id.slice(0, 8)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">{L('Date', 'తేదీ')}</span><span className="font-semibold text-gray-900">{placed}</span></div>
          {order.farmer && (
            <div className="flex justify-between"><span className="text-gray-500">{L('Farmer', 'రైతు')}</span><span className="font-semibold text-gray-900 text-right">{order.farmer.name} · {order.farmer.village}</span></div>
          )}
          <div className="flex justify-between"><span className="text-gray-500">{L('Payment', 'చెల్లింపు')}</span><span className="font-semibold text-gray-900">{order.payment_method_detail || (order.payment_method === 'cod' ? L('Cash on Delivery', 'డెలివరీ సమయంలో నగదు') : isOnlinePayment(order.payment_method) ? 'UPI' : order.payment_method || '—')}</span></div>
        </div>

        <div className="border-t border-dashed border-gray-300 py-3 space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-gray-700">{localizeName(order.produce_name, lang)} × {formatQty(order.quantity)} {order.unit || 'kg'}</span>
            <span className="font-semibold text-gray-900">₹{order.total_price ?? 0}</span>
          </div>
          {platformFeePaid > 0 && (
            <div className="flex justify-between text-xs">
              <span className="text-gray-500">{L('Platform fee', 'ప్లాట్‌ఫామ్ ఫీజు')}</span>
              <span className="font-semibold text-gray-900">₹{platformFeePaid}</span>
            </div>
          )}
        </div>

        <div className="border-t-2 border-gray-900 pt-2 flex justify-between items-center">
          <span className="text-sm font-bold text-gray-900">{L('Total Paid', 'మొత్తం చెల్లించారు')}</span>
          <span className="text-lg font-extrabold text-green-700">₹{totalPaid}</span>
        </div>

        <div className="mt-3 text-center">
          <span className="inline-block text-[10px] font-bold px-3 py-1 rounded-full bg-green-100 text-green-800">{L('✓ PAID', 'చెల్లించారు')}</span>
        </div>

        <p className="text-[9px] text-gray-400 text-center mt-3 break-all">Ref: {paymentRef}</p>
        <p className="text-[10px] font-semibold text-green-700 text-center mt-2">{L('Thank you for supporting our farmers — GoGrameen Team 🌱', 'మా రైతులకు మద్దతు ఇచ్చినందుకు ధన్యవాదాలు — గోగ్రామీణ్ టీం')}</p>

        <div className="yff-no-print mt-5 grid grid-cols-2 gap-2">
          <button onClick={onClose} className="border border-gray-300 text-gray-700 font-bold py-2.5 rounded-xl text-sm active:bg-gray-50">{L('Close', 'మూసివేయి')}</button>
          <button onClick={() => window.print()} className="bg-green-700 text-white font-bold py-2.5 rounded-xl text-sm active:bg-green-800">{L('Print', 'ప్రింట్')}</button>
        </div>
      </div>
    </div>
  )
}

function DeliveryPanel({ order }: { order: Order }) {
  const { L } = useLang()
  const ds: DeliveryStatus = (order.delivery_status as DeliveryStatus) || 'unassigned'

  const steps: Array<{ key: DeliveryStatus; label: string; sub: string; at: string | null | undefined }> = [
    { key: 'unassigned', label: L('Order placed', 'ఆర్డర్ పెట్టారు'), sub: L('Waiting for a delivery boy', 'డెలివరీ బాయ్ కోసం ఎదురుచూస్తున్నాం'), at: order.created_at },
    { key: 'assigned', label: L('Rider assigned', 'రైడర్ కేటాయించారు'), sub: L('On the way to farmer', 'రైతు వద్దకు వెళ్తున్నారు'), at: order.assigned_at },
    { key: 'picked_up', label: L('Picked up', 'తీసుకున్నారు'), sub: L('Collected from farmer', 'రైతు నుండి సేకరించారు'), at: order.picked_up_at },
    { key: 'out_for_delivery', label: L('Out for delivery', 'డెలివరీకి బయలుదేరారు'), sub: L('On the way to you', 'మీ వద్దకు వస్తున్నారు'), at: order.out_for_delivery_at },
    { key: 'delivered', label: L('Delivered', 'డెలివరీ అయ్యింది'), sub: L('Order completed', 'ఆర్డర్ పూర్తయ్యింది'), at: order.delivered_at },
  ]

  const stageIndex = (k: DeliveryStatus) => ['unassigned', 'assigned', 'picked_up', 'out_for_delivery', 'delivered'].indexOf(k)
  const current = stageIndex(ds)

  const formatAt = (iso: string | null | undefined) => {
    if (!iso) return ''
    const d = new Date(iso)
    return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-4">
      <div className="flex items-center gap-2">
        <span className="text-base">🛵</span>
        <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">
          {L('Home delivery', 'ఇంటికి డెలివరీ')}
        </p>
      </div>

      {/* Handover OTP — visible once a rider has been assigned. Customer
          reads this 4-digit code to the rider at the door so the system
          can confirm the right person received the goods. */}
      {ds !== 'unassigned' && ds !== 'delivered' && order.handover_otp && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-4 py-3 text-center">
          <p className="text-[10px] font-bold text-amber-800 uppercase tracking-wide">
            {L('Read this code to the delivery boy at your door', 'డోర్ వద్ద డెలివరీ బాయ్‌కు ఈ కోడ్ చెప్పండి')}
          </p>
          <p className="text-4xl font-black tracking-widest text-amber-900 mt-2 font-mono">
            {order.handover_otp}
          </p>
        </div>
      )}

      {ds === 'delivered' && (
        <div className="bg-green-50 border border-green-200 rounded-2xl px-4 py-3 text-center">
          <p className="text-sm font-extrabold text-green-800">✓ Delivered</p>
          <p className="text-xs text-green-700 mt-0.5">{formatAt(order.delivered_at)}</p>
        </div>
      )}

      {/* Status timeline */}
      <ol className="space-y-2">
        {steps.map((s, idx) => {
          const reached = idx <= current
          const isCurrent = idx === current
          return (
            <li key={s.key} className="flex items-start gap-3">
              <div className="flex flex-col items-center pt-0.5">
                <span className={`w-3 h-3 rounded-full ${reached ? 'bg-green-700' : 'bg-gray-200'} ${isCurrent ? 'ring-2 ring-green-200' : ''}`} />
                {idx < steps.length - 1 && (
                  <span className={`w-0.5 flex-1 mt-0.5 ${idx < current ? 'bg-green-700' : 'bg-gray-200'}`} style={{ minHeight: 14 }} />
                )}
              </div>
              <div className="flex-1 pb-1">
                <p className={`text-xs font-bold ${reached ? 'text-gray-900' : 'text-gray-400'}`}>{s.label}</p>
                <p className="text-[10px] text-gray-500 leading-snug">{s.sub}</p>
                {s.at && reached && (
                  <p className="text-[10px] text-gray-400 mt-0.5">{formatAt(s.at)}</p>
                )}
              </div>
            </li>
          )
        })}
      </ol>

      {/* Delivery address (always visible — confirms what consumer entered) */}
      {order.delivery_address && (
        <div className="border-t border-gray-100 pt-3">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-1">{L('Delivering to', 'డెలివరీ చిరునామా')}</p>
          <p className="text-xs text-gray-800 leading-snug whitespace-pre-line">{order.delivery_address}</p>
          {order.delivery_city && (
            <p className="text-xs text-gray-600 mt-0.5">🏙️ {order.delivery_city}</p>
          )}
          {order.delivery_landmark && (
            <p className="text-xs text-gray-600 mt-0.5">📍 {order.delivery_landmark}</p>
          )}
          {order.delivery_pincode && (
            <p className="text-xs text-gray-600">PIN: {order.delivery_pincode}</p>
          )}
        </div>
      )}

      {/* Rider contact — only when assigned (and not yet delivered) */}
      {order.rider && ds !== 'delivered' && (
        <div className="border-t border-gray-100 pt-3">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">{L('Delivery boy', 'డెలివరీ బాయ్')}</p>
          <p className="text-sm font-bold text-gray-900 mt-1">{order.rider.name || 'Your delivery partner'}</p>
          <a
            href={`tel:${order.rider.phone}`}
            className="mt-2 w-full inline-flex items-center justify-center gap-2 bg-blue-600 text-white font-bold py-3 rounded-xl text-sm active:bg-blue-700"
          >
            📞 Call · {order.rider.phone}
          </a>
        </div>
      )}
    </div>
  )
}

// Order status timeline for self-pickup and courier orders. Home delivery has
// its own richer DeliveryPanel; this covers the pickup and courier lifecycles.
// Courier diverges after "Confirmed": Shipped → Received instead of Ready →
// Picked up, so a courier buyer sees the right milestones (and dates).
function OrderStatusPanel({ order }: { order: Order }) {
  const { L } = useLang()
  const approved = order.status === 'approved'
  // Every farmer-fulfilled type now follows the same Shipped → Delivered
  // lifecycle. Rider home deliveries never reach this panel. The only difference
  // is which field stamps the final step (received_at for a shipped order,
  // collected_at for a self-pickup) and the header label.
  const isShippedFlow = order.delivery_type === 'courier' || order.delivery_type === 'home_delivery'
  const collected = !!order.collected_at
  const shipped = !!order.shipped_at
  const received = !!order.received_at
  const delivered = received || collected
  // Closed by the farmer without the buyer's code — never claim a code was used.
  const farmerResolved = !!order.farmer_resolved_at
  const byFarmer = L('Marked completed by the farmer', 'రైతు పూర్తయినట్లు గుర్తించారు')
  // Online orders that have been paid show an extra "Payment received" step.
  const paidOnline = isOnlinePayment(order.payment_method) && isOrderPaid(order.payment_status)

  const fmt = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''

  type Step = { label: string; sub: string; at: string; done: boolean }
  const steps: Step[] = [
    { label: L('Order placed', 'ఆర్డర్ పెట్టారు'), sub: L('We received your order', 'మీ ఆర్డర్ అందింది'), at: fmt(order.created_at), done: true },
    ...(paidOnline
      ? [{ label: L('Payment received', 'చెల్లింపు అందింది'), sub: L(`${order.payment_method_detail || 'UPI'} payment confirmed`, `${order.payment_method_detail || 'UPI'} చెల్లింపు ధృవీకరించబడింది`), at: fmt(order.paid_at), done: true }]
      : []),
    { label: L('Confirmed by farmer', 'రైతు ధృవీకరించారు'), sub: L('Farmer accepted your order', 'రైతు అంగీకరించారు'), at: fmt(order.confirmed_at), done: approved },
    // Delivery: Shipped (on the way) → Delivered, stamped when the farmer enters
    // the buyer's code at the door. Self-pickup: a single "Collected" step,
    // stamped when the farmer enters the code at the farm. Either way the buyer
    // never marks the order themselves — they just show their code.
    ...(isShippedFlow
      ? [
          { label: L('Shipped', 'షిప్ చేయబడింది'), sub: L('Farmer is on the way to your address', 'రైతు మీ చిరునామాకు వస్తున్నారు'), at: fmt(order.shipped_at), done: shipped },
          { label: L('Delivered', 'డెలివరీ అయింది'), sub: farmerResolved ? byFarmer : L('Farmer confirmed delivery with your code', 'మీ కోడ్‌తో రైతు డెలివరీ ధృవీకరించారు'), at: fmt(order.received_at || order.collected_at), done: delivered },
        ]
      : [
          { label: L('Collected', 'తీసుకువెళ్ళారు'), sub: farmerResolved ? byFarmer : L('Farmer confirmed pickup with your code', 'మీ కోడ్‌తో రైతు పికప్ ధృవీకరించారు'), at: fmt(order.collected_at), done: collected },
        ]),
  ]

  // Current = the furthest milestone reached (last step marked done).
  let current = 0
  steps.forEach((s, i) => { if (s.done) current = i })

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-4">
      {/* Header — mirrors the home-delivery panel so every order type's tracker
          looks the same, just with the icon/label for this fulfilment type. */}
      <div className="flex items-center gap-2">
        <span className="text-base">{order.delivery_type === 'home_delivery' ? '🛵' : isShippedFlow ? '📦' : '🧺'}</span>
        <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">
          {order.delivery_type === 'home_delivery'
            ? L('Home delivery', 'ఇంటి డెలివరీ')
            : isShippedFlow ? L('Courier delivery', 'కొరియర్ డెలివరీ') : L('Farm pickup', 'ఫామ్ పికప్')}
        </p>
      </div>

      {/* Handover code — the buyer reads this to the farmer at handover (at the
          farm for pickup, or at the door for farmer-driven delivery). The farmer
          types it into their order to complete it; the buyer never marks the
          order themselves. Shown while approved and not yet completed. */}
      {approved && !delivered && order.handover_otp && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-4 py-3 text-center">
          <p className="text-[10px] font-bold text-amber-800 uppercase tracking-wide">
            {isShippedFlow
              ? L('Show this code to the farmer at delivery', 'డెలివరీ సమయంలో రైతుకు ఈ కోడ్ చూపించండి')
              : L('Show this code to the farmer at pickup', 'పికప్ సమయంలో రైతుకు ఈ కోడ్ చూపించండి')}
          </p>
          <p className="text-4xl font-black tracking-widest text-amber-900 mt-2 font-mono">
            {order.handover_otp}
          </p>
          <p className="text-[10px] text-amber-700 mt-1 leading-snug">
            {L('The farmer enters it to complete your order.', 'మీ ఆర్డర్ పూర్తి చేయడానికి రైతు దీన్ని నమోదు చేస్తారు.')}
          </p>
        </div>
      )}

      {/* Prominent completion banner once the order is resolved — same style as
          the "Delivered" banner on the home-delivery tracker. */}
      {delivered && (
        <div className="bg-green-50 border border-green-200 rounded-2xl px-4 py-3 text-center">
          <p className="text-sm font-extrabold text-green-800">
            ✓ {isShippedFlow ? L('Delivered', 'డెలివరీ అయింది') : L('Collected', 'తీసుకువెళ్ళారు')}
          </p>
          <p className="text-xs text-green-700 mt-0.5">{fmt(order.received_at || order.collected_at)}</p>
          {farmerResolved && (
            <p className="text-[11px] text-green-800 mt-1 leading-snug">
              {byFarmer}. {L('If you did not receive this order, use Report a problem below.', 'మీకు ఈ ఆర్డర్ అందకపోతే, కింద "సమస్యను నివేదించండి" నొక్కండి.')}
            </p>
          )}
        </div>
      )}

      <ol className="space-y-2">
        {steps.map((s, idx) => {
          const reached = idx <= current
          const isCurrent = idx === current
          return (
            <li key={s.label} className="flex items-start gap-3">
              <div className="flex flex-col items-center pt-0.5">
                <span className={`w-3 h-3 rounded-full ${reached ? 'bg-green-700' : 'bg-gray-200'} ${isCurrent ? 'ring-2 ring-green-200' : ''}`} />
                {idx < steps.length - 1 && (
                  <span className={`w-0.5 mt-0.5 ${idx < current ? 'bg-green-700' : 'bg-gray-200'}`} style={{ minHeight: 14 }} />
                )}
              </div>
              <div className="flex-1 pb-1">
                <p className={`text-xs font-bold ${reached ? 'text-gray-900' : 'text-gray-400'}`}>{s.label}</p>
                <p className="text-[10px] text-gray-500 leading-snug">{s.sub}</p>
                {s.at && reached && <p className="text-[10px] text-gray-400 mt-0.5">{s.at}</p>}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

// Refund timeline. Maps the stored refund_status (our manual 'initiated', or
// a gateway status normalised to 'pending' / 'processed' / 'failed') onto a simple
// buyer-facing progression: Initiated → Processing → Credited.
function RefundPanel({ order }: { order: Order }) {
  const { L } = useLang()
  const rs = (order.refund_status || '').toLowerCase()
  const failed = rs === 'failed'
  const amount = order.refund_amount ?? order.total_price ?? 0

  // current = how far along the 3-step bar we are.
  // initiated → 0, pending → 1, processed → 2 (credited).
  const current = rs === 'processed' ? 2 : rs === 'pending' ? 1 : 0

  const steps = [
    { label: L('Refund initiated', 'రీఫండ్ మొదలైంది'), sub: L('We started your refund', 'మీ రీఫండ్ ప్రారంభించాం') },
    { label: L('Processing', 'ప్రాసెస్ అవుతోంది'), sub: L('Sent to your bank/UPI', 'మీ బ్యాంక్/UPIకి పంపాం') },
    { label: L('Credited', 'జమ అయింది'), sub: L('Reflects in 3–5 business days', '3–5 పని రోజుల్లో కనిపిస్తుంది') },
  ]

  const refundedAt = order.refunded_at
    ? new Date(order.refunded_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null

  // The buyer said "I paid" but nobody has checked the money arrived yet, so the
  // refund is not under way — no progress bar, just what happens next.
  if (rs === VERIFY_PAYMENT) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-1.5">
        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
          {L(`💸 Refund of ₹${amount} after payment check`, `💸 చెల్లింపు తనిఖీ తర్వాత ₹${amount} రీఫండ్`)}
        </span>
        <p className="text-sm text-amber-900 leading-snug">
          {L('The farmer will check that your UPI payment reached them. Once it is confirmed, your money is sent back.', 'మీ UPI చెల్లింపు అందిందో లేదో రైతు చూస్తారు. నిర్ధారించిన తర్వాత మీ డబ్బు తిరిగి పంపిస్తారు.')}
        </p>
      </div>
    )
  }

  if (failed) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-1.5">
        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-800">
          {L('⚠️ Refund failed', 'రీఫండ్ విఫలమైంది')}
        </span>
        <p className="text-sm text-red-800 leading-snug">
          {L(`Your refund of ₹${amount} could not be processed. Please contact support and we'll fix it.`, `మీ ₹${amount} రీఫండ్ ప్రాసెస్ కాలేదు. దయచేసి సపోర్ట్‌ను సంప్రదించండి, మేము సరి చేస్తాం.`)}
        </p>
      </div>
    )
  }

  return (
    <div className="bg-purple-50 border border-purple-200 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
          💸 Refund of ₹{amount}
        </span>
        {refundedAt && <span className="text-[10px] text-purple-500">{refundedAt}</span>}
      </div>

      <ol className="space-y-2">
        {steps.map((s, idx) => {
          const reached = idx <= current
          const isCurrent = idx === current
          return (
            <li key={s.label} className="flex items-start gap-3">
              <div className="flex flex-col items-center pt-0.5">
                <span className={`w-3 h-3 rounded-full ${reached ? 'bg-purple-600' : 'bg-purple-200'} ${isCurrent ? 'ring-2 ring-purple-200' : ''}`} />
                {idx < steps.length - 1 && (
                  <span className={`w-0.5 mt-0.5 ${idx < current ? 'bg-purple-600' : 'bg-purple-200'}`} style={{ minHeight: 14 }} />
                )}
              </div>
              <div className="flex-1 pb-1">
                <p className={`text-xs font-bold ${reached ? 'text-purple-900' : 'text-purple-300'}`}>{s.label}</p>
                <p className="text-[10px] text-purple-500 leading-snug">{s.sub}</p>
              </div>
            </li>
          )
        })}
      </ol>

      {/* On a buyer cancellation the platform fee is withheld — show it clearly
          so the refund total is never mistaken for the full amount paid. A
          farmer decline refunds in full, so this note is cancel-only. */}
      {order.status === 'cancelled' && (order.platform_fee ?? 0) > 0 && (
        <p className="text-[11px] text-gray-600 leading-snug border-t border-purple-100 pt-2">
          {L('Platform fee of ', 'రద్దు చేసినప్పుడు ')}
          <span className="font-bold text-red-600">₹{order.platform_fee}</span>
          {L(' is not refunded on a cancellation.', ' ప్లాట్‌ఫామ్ ఫీజు తిరిగి ఇవ్వబడదు.')}
        </p>
      )}

      {order.refund_id && (
        <p className="text-[10px] text-purple-400 font-mono border-t border-purple-100 pt-2">Ref: {order.refund_id}</p>
      )}
    </div>
  )
}
