'use client'

import WholesaleOrderBadge from '@/components/WholesaleOrderBadge'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useLang } from '@/lib/LanguageContext'
import { localizeName, localizeUnit } from '@/lib/localizeName'
import { cashDue, isDepositPaid, isGatewayMethod, isOrderPaid, isPaymentClaimed, refundStatusLabel, VERIFY_PAYMENT } from '@/lib/payment'
import { canPayNow } from '@/lib/payPending'
import PayNowButton from '@/components/consumer/PayNowButton'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import { supabase } from '@/lib/supabase'
import { formatQty } from '@/lib/saleStep'
import ComplaintModal from '@/components/consumer/ComplaintModal'
import ProduceReviewBox, { type MyReview } from '@/components/consumer/ProduceReviewBox'
import { canBuyerCancel } from '@/components/consumer/OrderCard'
import { canGiveFeedback, isOrderCompleted } from '@/lib/orderFeedback'
import CancelOrderModal from '@/components/consumer/CancelOrderModal'
import { BillRow, CartAlert, LeafIcon, PinIcon } from '@/components/consumer/CartParts'
import {
  CalendarIcon, CallIcon, ChatIcon, HandoverCode, HelpIcon, LockIcon, ORDER_DANGER, ORDER_PLAIN, ORDER_PRIMARY,
  OrderCardBox, OrderLine, OrderLoading, OrderNotice, OrderSteps, OrderTag, OrdersHeader, ReceiptIcon, plainStatus, statusTone,
} from '@/components/consumer/OrderParts'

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
  // Part-paid COD: the prepaid deposit, and the cash still owed at handover.
  cod_deposit?: number | null
  cod_balance_due?: number | null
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
      if (isOrderPaid(o.payment_status)) return `${m} · ${L('Paid', 'చెల్లించారు')}`
      if (isPaymentClaimed(o.payment_status))
        return `${m} · ${L('Awaiting farmer confirmation', 'రైతు ధృవీకరణ కోసం వేచి ఉంది')}`
      if (o.payment_status === 'failed') return `${m} · ${L('Not received', 'అందలేదు')}`
      return L('Payment Pending', 'చెల్లింపు పెండింగ్')
    }
    return o.payment_method ?? '—'
  }

  // There is still (or was) something to track.
  const live = !!order && order.status !== 'declined' && order.status !== 'cancelled'
  const unit = localizeUnit(order?.unit || 'kg', lang)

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
    <main className="min-h-screen bg-gg-surface pb-28">
      <OrdersHeader title={L('Order details', 'ఆర్డర్ వివరాలు')} fallback="/consumer/orders" />

      <div className="px-4 pt-4 space-y-4 max-w-lg mx-auto">
        {state.status === 'anonymous' ? (
          <OrderNotice icon={<LockIcon size={26} />} title={L('Log in to view this order', 'ఈ ఆర్డర్ చూడటానికి లాగిన్ అవ్వండి')}>
            <button type="button" onClick={openAuth} className={ORDER_PRIMARY}>{L('Log in', 'లాగిన్')}</button>
          </OrderNotice>
        ) : loading ? (
          <OrderLoading />
        ) : error ? (
          <CartAlert>{error}</CartAlert>
        ) : !order ? null : (
          <>
            {/* What was ordered, and where it stands */}
            <OrderCardBox>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="gg-serif text-[21px] font-semibold text-gg-primary leading-tight break-words">
                    {localizeName(order.produce_name, lang) || '—'}
                  </h2>
                  <p className="text-[14px] text-gg-muted mt-1">
                    {formatQty(order.quantity)} {unit}
                    {order.total_price ? ` · ₹${order.total_price}` : ''}
                  </p>
                </div>
                <div className="flex-shrink-0 max-w-[45%] text-right">
                  <OrderTag tone={statusTone(order.status)}>{plainStatus(statusLabel(order.status))}</OrderTag>
                </div>
              </div>
              <div className="mt-2 empty:hidden"><WholesaleOrderBadge order={order} audience="buyer" note /></div>

              {/* When to expect it, as the farmer scheduled it. */}
              {order.fulfillment_date && live && (
                <div className="mt-3 bg-gg-sage rounded-xl px-3 py-3 text-gg-primary">
                  <OrderLine icon={<CalendarIcon />}>
                    <span className="block text-[13px] text-gg-muted">
                      {order.delivery_type === 'home_delivery'
                        ? L('Delivery date & time', 'డెలివరీ తేదీ & సమయం')
                        : L('Pickup date & time', 'పికప్ తేదీ & సమయం')}
                    </span>
                    <b className="font-semibold text-[15px]">
                      {new Date(order.fulfillment_date).toLocaleString('en-IN', {
                        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
                        hour: '2-digit', minute: '2-digit',
                      })}
                    </b>
                  </OrderLine>
                  {order.reschedule_reason && (
                    <p className="text-[13px] text-gg-tertiary mt-1.5 leading-snug">
                      {L('Date changed by farmer', 'రైతు తేదీ మార్చారు')}: {order.reschedule_reason}
                    </p>
                  )}
                </div>
              )}

              <dl className="mt-3 pt-3 border-t border-gg-line space-y-1.5 text-[14px]">
                {([
                  [L('Order number', 'ఆర్డర్ నంబర్'), order.order_code],
                  [L('Placed', 'నమోదైంది'), `${orderDate}, ${orderTime}`],
                  [L('Payment', 'చెల్లింపు'), paymentLabel(order)],
                ] as const).filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4">
                    <dt className="text-gg-muted flex-shrink-0">{k}</dt>
                    <dd className="text-gg-primary font-medium text-right break-words min-w-0">{v}</dd>
                  </div>
                ))}
              </dl>

              {/* Pay Now — online payment still pending or failed (2026-11-13). */}
              {canPayNow(order) && (
                <div className="mt-4">
                  <PayNowButton orderId={order.id} onPaid={refetchOrder} />
                </div>
              )}
            </OrderCardBox>

            {/* Decline reason */}
            {order.status === 'declined' && order.decline_reason && (
              <div className="bg-red-50 text-red-900 rounded-2xl p-4">
                <p className="text-[14px] font-semibold">{L('Decline reason', 'కారణం')}</p>
                <p className="text-[14px] mt-1 leading-snug">{order.decline_reason}</p>
              </div>
            )}

            {/* Cancelled, and why */}
            {order.status === 'cancelled' && (
              <div className="bg-gg-surface-mid text-gg-primary rounded-2xl p-4">
                <p className="text-[15px] font-semibold">{L('Order cancelled', 'ఆర్డర్ రద్దు అయింది')}</p>
                {order.decline_reason && (
                  <p className="text-[14px] mt-1 leading-snug">{L('Reason', 'కారణం')}: {order.decline_reason}</p>
                )}
              </div>
            )}

            {/* Refund status — shown whenever a refund exists for this order */}
            {order.refund_status && <RefundPanel order={order} />}

            {/* Rider tracking + handover code — only for rider-driven home
                deliveries. Hidden once the order is declined or cancelled —
                there's no delivery to track. */}
            {riderAssigned && live && <DeliveryPanel order={order} />}

            {/* Status timeline for everything else: self-pickup, courier, and
                farmer-shipped home deliveries (Shipped → Received). */}
            {!riderAssigned && live && <OrderStatusPanel order={order} />}

            {(order.pickup_location || order.pickup_phone || order.pickup_location_phone) && (
              <OrderCardBox title={L('Pickup', 'పికప్')}>
                <div className="space-y-2">
                  {order.pickup_location && <OrderLine icon={<PinIcon />}>{order.pickup_location}</OrderLine>}
                  {/* The number they left, so they can check it before the
                      farmer tries to call it. */}
                  {order.pickup_phone && (
                    <OrderLine icon={<CallIcon />}>{L('Your number', 'మీ నంబర్')}: +91 {order.pickup_phone}</OrderLine>
                  )}
                  {/* The number to call AT the point — a button, because this is
                      the screen the buyer opens when they are standing there. */}
                  {order.pickup_location_phone && (
                    <a href={`tel:${order.pickup_location_phone}`} className={ORDER_PLAIN}>
                      <CallIcon /> {L('Call', 'కాల్')} · +91 {order.pickup_location_phone}
                    </a>
                  )}
                </div>
              </OrderCardBox>
            )}

            {/* Bill — on EVERY order: item amount, platform fee (₹0 when none
                applied), the total, and a one-line refund summary (the full
                refund timeline lives in RefundPanel). */}
            <OrderCardBox title={L('Bill details', 'బిల్ వివరాలు')}>
              <div className="space-y-2">
                <BillRow label={L('Farmer Price', 'రైతు ధర')} value={`₹${order.total_price ?? 0}`} />
                <BillRow label={L('Platform fee', 'ప్లాట్‌ఫామ్ ఫీజు')} value={`₹${Number(order.platform_fee) || 0}`} />
                {(Number(order.delivery_fee) || 0) > 0 && (
                  <BillRow label={L('Delivery charge', 'డెలివరీ ఛార్జ్')} value={`₹${Number(order.delivery_fee) || 0}`} />
                )}
                <div className="border-t border-gg-line pt-3 flex items-center justify-between gap-3 text-gg-primary">
                  <span className="text-[15px] font-semibold">
                    {isOrderPaid(order.payment_status) ? L('Total paid', 'మొత్తం చెల్లించారు') : L('Total', 'మొత్తం')}
                  </span>
                  <span className="text-[20px] font-bold tabular-nums">₹{orderTotal(order)}</span>
                </div>
                {isDepositPaid(order.payment_status) && (Number(order.cod_deposit) || 0) > 0 && (
                  <BillRow label={L('Deposit paid', 'చెల్లించిన డిపాజిట్')} value={`₹${order.cod_deposit}`} />
                )}
                {cashDue(order) > 0 && (
                  <BillRow label={L('Cash to pay at handover', 'అందుకునేటప్పుడు చెల్లించాల్సిన నగదు')} value={<b className="font-semibold">₹{cashDue(order)}</b>} />
                )}
                {order.refund_status && order.refund_status !== 'failed' && (
                  <BillRow
                    label={L(refundStatusLabel(order.refund_status).en, refundStatusLabel(order.refund_status).te)}
                    value={<b className="font-semibold text-gg-success">₹{order.refund_amount ?? order.total_price ?? 0}</b>}
                  />
                )}
                {order.refund_status === 'failed' && (
                  <BillRow
                    label={<b className="font-semibold text-red-700">{L('Refund pending (manual)', 'రీఫండ్ పెండింగ్ (మాన్యువల్)')}</b>}
                    note={L('The automatic refund could not be processed. Our team will refund you manually within a few days.', 'ఆటోమేటిక్ రీఫండ్ జరగలేదు. మా బృందం కొన్ని రోజుల్లో మాన్యువల్‌గా రీఫండ్ చేస్తుంది.')}
                    value={<b className="font-semibold text-red-700">₹{order.refund_amount ?? order.total_price ?? 0}</b>}
                  />
                )}
                {(order.status === 'cancelled' || order.status === 'declined')
                  && !order.refund_status
                  && !isOrderPaid(order.payment_status) && (
                  <p className="text-[13px] text-gg-muted leading-snug">
                    {L('No payment was made for this order, so there is nothing to refund.', 'ఈ ఆర్డర్‌కు చెల్లింపు జరగలేదు, కాబట్టి రీఫండ్ అవసరం లేదు.')}
                  </p>
                )}
              </div>
              {isOrderPaid(order.payment_status) && (
                <button type="button" onClick={() => setShowReceipt(true)} className={`${ORDER_PLAIN} mt-4`}>
                  <ReceiptIcon /> {L('View receipt', 'రసీదు చూడండి')}
                </button>
              )}
            </OrderCardBox>

            {/* Payment screenshot */}
            {order.payment_method === 'upi' && (
              <OrderCardBox title={L('Payment screenshot', 'చెల్లింపు స్క్రీన్‌షాట్')}>
                {!order.payment_proof_path ? (
                  <p className="text-[14px] text-gg-muted">{L('No screenshot uploaded yet.', 'ఇంకా స్క్రీన్‌షాట్ అప్‌లోడ్ కాలేదు.')}</p>
                ) : proofLoading ? (
                  <p className="text-[14px] text-gg-muted">{L('Loading...', 'లోడ్ అవుతోంది...')}</p>
                ) : proofUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={proofUrl}
                    alt={L('Payment screenshot', 'చెల్లింపు స్క్రీన్‌షాట్')}
                    className="w-full max-h-96 object-contain rounded-xl border border-gg-line bg-gg-surface-low"
                  />
                ) : (
                  <CartAlert>{L('Could not load screenshot. Please refresh.', 'స్క్రీన్‌షాట్ లోడ్ కాలేదు. రిఫ్రెష్ చేయండి.')}</CartAlert>
                )}
              </OrderCardBox>
            )}

            {/* Farmer details */}
            {order.farmer && (
              <OrderCardBox title={L('Farmer', 'రైతు')}>
                <div className="flex items-center gap-3">
                  <span className="w-12 h-12 rounded-full bg-gg-sage border border-gg-line text-gg-primary flex items-center justify-center flex-shrink-0" aria-hidden><LeafIcon /></span>
                  <div className="min-w-0">
                    <p className="text-[16px] font-semibold text-gg-primary leading-tight break-words">{order.farmer.name}</p>
                    <p className="text-[13px] text-gg-muted mt-0.5">{order.farmer.village}</p>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  {whatsappHref && (
                    <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={ORDER_PRIMARY}>
                      <ChatIcon /> {L('Contact Farmer', 'రైతును సంప్రదించు')}
                    </a>
                  )}
                  <Link href={`/farmer/${order.farmer.slug}`} className={ORDER_PLAIN}>
                    {L('View farm profile', 'రైతు ప్రొఫైల్ చూడండి')}
                  </Link>
                </div>
              </OrderCardBox>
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

            {/* Report a problem — pins the complaint to this order automatically */}
            <button type="button" onClick={() => setShowComplaint(true)} className={ORDER_PLAIN}>
              <HelpIcon /> {L('Report a problem', 'సమస్యను నివేదించండి')}
            </button>

            {canCancel && (
              <button type="button" onClick={() => setShowCancel(true)} disabled={cancelling} className={ORDER_DANGER}>
                {cancelling ? L('Cancelling...', 'రద్దు చేస్తోంది...') : L('Cancel order', 'ఆర్డర్ రద్దు')}
              </button>
            )}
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
        <CancelOrderModal
          order={order}
          cancelling={cancelling}
          onClose={() => setShowCancel(false)}
          onConfirm={handleCancel}
        />
      )}
    </main>
  )
}

/** Everything the buyer pays: the item, the platform fee and the delivery. */
const orderTotal = (o: Order) => (Number(o.total_price) || 0) + (Number(o.platform_fee) || 0) + (Number(o.delivery_fee) || 0)

// Printable payment receipt. Shown as an overlay; the print stylesheet hides
// everything except .yff-receipt so "Print / Save as PDF" produces a clean
// one-page receipt on both phones and laptops.
function ReceiptOverlay({ order, onClose }: { order: Order; onClose: () => void }) {
  const { lang, L } = useLang()
  const placed = new Date(order.created_at).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
  const paymentRef = order.cashfree_payment_id || order.razorpay_payment_id || order.order_code || order.id
  // Platform fee and delivery charge the buyer paid (stamped per row).
  const extras = [
    { label: L('Platform fee', 'ప్లాట్‌ఫామ్ ఫీజు'), amount: Number(order.platform_fee) || 0 },
    { label: L('Delivery charge', 'డెలివరీ ఛార్జ్'), amount: Number(order.delivery_fee) || 0 },
  ].filter((x) => x.amount > 0)

  return (
    <div className="fixed inset-0 z-[130] bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <style>{`@media print {
        body * { visibility: hidden !important; }
        .yff-receipt, .yff-receipt * { visibility: visible !important; }
        .yff-receipt { position: absolute; left: 0; top: 0; width: 100%; box-shadow: none !important; }
        .yff-no-print { display: none !important; }
      }`}</style>

      <div className="yff-receipt bg-white rounded-2xl w-full max-w-sm p-6 my-auto text-gg-primary text-[13px]">
        <div className="text-center border-b border-dashed border-gg-line pb-3">
          <p className="gg-serif text-[22px] font-bold leading-tight">Go Grameen</p>
          <p className="text-[13px] text-gg-muted">{L('Payment Receipt', 'చెల్లింపు రసీదు')}</p>
        </div>

        <div className="py-3 space-y-1.5">
          <div className="flex justify-between gap-3"><span className="text-gg-muted flex-shrink-0">{L('Order ID', 'ఆర్డర్ ID')}</span><span className="font-mono font-bold">{order.order_code || order.id.slice(0, 8)}</span></div>
          <div className="flex justify-between gap-3"><span className="text-gg-muted flex-shrink-0">{L('Date', 'తేదీ')}</span><span className="font-semibold">{placed}</span></div>
          {order.farmer && (
            <div className="flex justify-between gap-3"><span className="text-gg-muted flex-shrink-0">{L('Farmer', 'రైతు')}</span><span className="font-semibold text-right">{order.farmer.name} · {order.farmer.village}</span></div>
          )}
          <div className="flex justify-between gap-3"><span className="text-gg-muted flex-shrink-0">{L('Payment', 'చెల్లింపు')}</span><span className="font-semibold">{order.payment_method_detail || (order.payment_method === 'cod' ? L('Cash on Delivery', 'డెలివరీ సమయంలో నగదు') : isOnlinePayment(order.payment_method) ? 'UPI' : order.payment_method || '—')}</span></div>
        </div>

        <div className="border-t border-dashed border-gg-line py-3 space-y-1.5">
          <div className="flex justify-between gap-3">
            <span className="">{localizeName(order.produce_name, lang)} × {formatQty(order.quantity)} {localizeUnit(order.unit || 'kg', lang)}</span>
            <span className="font-semibold">₹{order.total_price ?? 0}</span>
          </div>
          {extras.map((x) => (
            <div key={x.label} className="flex justify-between">
              <span className="text-gg-muted">{x.label}</span>
              <span className="font-semibold">₹{x.amount}</span>
            </div>
          ))}
        </div>

        <div className="border-t-2 border-gg-primary pt-2 flex justify-between items-center">
          <span className="text-[15px] font-bold">{L('Total Paid', 'మొత్తం చెల్లించారు')}</span>
          <span className="text-[20px] font-bold tabular-nums">₹{orderTotal(order)}</span>
        </div>

        <div className="mt-3 text-center">
          <span className="inline-block text-[12px] font-bold px-3 py-1 rounded-lg bg-gg-success-bg text-gg-on-success-bg">{L('✓ PAID', 'చెల్లించారు')}</span>
        </div>

        <p className="text-[11px] text-gg-muted text-center mt-3 break-all">Ref: {paymentRef}</p>
        <p className="text-[12px] font-semibold text-center mt-2">{L('Thank you for supporting our farmers — GoGrameen Team 🌱', 'మా రైతులకు మద్దతు ఇచ్చినందుకు ధన్యవాదాలు — గోగ్రామీణ్ టీం')}</p>

        <div className="yff-no-print mt-5 grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className={ORDER_PLAIN}>{L('Close', 'మూసివేయి')}</button>
          <button type="button" onClick={() => window.print()} className={ORDER_PRIMARY}>{L('Print', 'ప్రింట్')}</button>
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
    <OrderCardBox title={L('Home delivery', 'ఇంటికి డెలివరీ')}>
      <div className="space-y-4">
        {/* Handover OTP — visible once a rider has been assigned. Customer
            reads this 4-digit code to the rider at the door so the system
            can confirm the right person received the goods. */}
        {ds !== 'unassigned' && ds !== 'delivered' && order.handover_otp && (
          <HandoverCode title={L('Read this code to the delivery boy at your door', 'డోర్ వద్ద డెలివరీ బాయ్‌కు ఈ కోడ్ చెప్పండి')} code={order.handover_otp} />
        )}

        {ds === 'delivered' && <DoneBanner title={L('Delivered', 'డెలివరీ అయింది')} at={formatAt(order.delivered_at)} />}

        <OrderSteps current={current} steps={steps.map((s) => ({ label: s.label, sub: s.sub, at: formatAt(s.at) }))} />

        <DeliveryAddress order={order} />

        {/* Rider contact — only when assigned (and not yet delivered) */}
        {order.rider && ds !== 'delivered' && (
          <div className="border-t border-gg-line pt-4">
            <p className="text-[13px] text-gg-muted">{L('Delivery boy', 'డెలివరీ బాయ్')}</p>
            <p className="text-[15px] font-semibold text-gg-primary mt-0.5">{order.rider.name || L('Your delivery partner', 'మీ డెలివరీ భాగస్వామి')}</p>
            <a href={`tel:${order.rider.phone}`} className={`${ORDER_PRIMARY} mt-3`}>
              <CallIcon /> {L('Call', 'కాల్')} · {order.rider.phone}
            </a>
          </div>
        )}
      </div>
    </OrderCardBox>
  )
}

/** Finished — shown above the timeline, for every kind of order. */
function DoneBanner({ title, at, note }: { title: string; at: string; note?: string }) {
  return (
    <div className="bg-gg-success-bg text-gg-on-success-bg rounded-2xl px-4 py-3 text-center">
      <p className="text-[15px] font-bold">{title}</p>
      {at && <p className="text-[13px] mt-0.5">{at}</p>}
      {note && <p className="text-[13px] mt-1 leading-snug">{note}</p>}
    </div>
  )
}

// Confirms the address the buyer entered. Also on farmer-delivered orders
// (2026-12-24): it used to show only once a rider was assigned.
function DeliveryAddress({ order }: { order: Order }) {
  const { L } = useLang()
  if (!order.delivery_address) return null
  const rest = [order.delivery_landmark, order.delivery_city].filter(Boolean).join(', ')
  return (
    <div className="border-t border-gg-line pt-4">
      <p className="text-[13px] text-gg-muted mb-1.5">{L('Delivering to', 'డెలివరీ చిరునామా')}</p>
      <OrderLine icon={<PinIcon />}>
        <span className="whitespace-pre-line">{order.delivery_address}</span>
        {rest && <span className="block text-gg-muted">{rest}</span>}
        {order.delivery_pincode && <span className="block text-gg-muted">PIN: {order.delivery_pincode}</span>}
        {order.delivery_alt_phone && <span className="block text-gg-muted">{L('Alternate phone', 'ప్రత్యామ్నాయ ఫోన్')}: {order.delivery_alt_phone}</span>}
      </OrderLine>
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
    <OrderCardBox
      title={order.delivery_type === 'home_delivery'
        ? L('Home delivery', 'ఇంటి డెలివరీ')
        : isShippedFlow ? L('Courier delivery', 'కొరియర్ డెలివరీ') : L('Farm pickup', 'ఫామ్ పికప్')}
    >
      <div className="space-y-4">
        {/* Handover code — the buyer reads this to the farmer at handover (at
            the farm for pickup, or at the door for farmer-driven delivery). The
            farmer types it into their order to complete it; the buyer never
            marks the order themselves. Shown while approved and not completed. */}
        {approved && !delivered && order.handover_otp && (
          <HandoverCode
            title={isShippedFlow
              ? L('Show this code to the farmer at delivery', 'డెలివరీ సమయంలో రైతుకు ఈ కోడ్ చూపించండి')
              : L('Show this code to the farmer at pickup', 'పికప్ సమయంలో రైతుకు ఈ కోడ్ చూపించండి')}
            code={order.handover_otp}
            note={L('The farmer enters it to complete your order.', 'మీ ఆర్డర్ పూర్తి చేయడానికి రైతు దీన్ని నమోదు చేస్తారు.')}
          />
        )}

        {delivered && (
          <DoneBanner
            title={isShippedFlow ? L('Delivered', 'డెలివరీ అయింది') : L('Collected', 'తీసుకువెళ్ళారు')}
            at={fmt(order.received_at || order.collected_at)}
            note={farmerResolved
              ? `${byFarmer}. ${L('If you did not receive this order, use Report a problem below.', 'మీకు ఈ ఆర్డర్ అందకపోతే, కింద "సమస్యను నివేదించండి" నొక్కండి.')}`
              : undefined}
          />
        )}

        <OrderSteps steps={steps} current={current} />

        {isShippedFlow && <DeliveryAddress order={order} />}
      </div>
    </OrderCardBox>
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
      <div className="bg-gg-warn-bg text-gg-on-warn-bg rounded-2xl p-4">
        <p className="text-[15px] font-semibold leading-snug">{L(`Refund of ₹${amount} after payment check`, `చెల్లింపు తనిఖీ తర్వాత ₹${amount} రీఫండ్`)}</p>
        <p className="text-[14px] mt-1 leading-snug">
          {L('The farmer will check that your UPI payment reached them. Once it is confirmed, your money is sent back.', 'మీ UPI చెల్లింపు అందిందో లేదో రైతు చూస్తారు. నిర్ధారించిన తర్వాత మీ డబ్బు తిరిగి పంపిస్తారు.')}
        </p>
      </div>
    )
  }

  if (failed) {
    return (
      <div className="bg-red-50 text-red-900 rounded-2xl p-4">
        <p className="text-[15px] font-semibold">{L('Refund failed', 'రీఫండ్ విఫలమైంది')}</p>
        <p className="text-[14px] mt-1 leading-snug">
          {L(`Your refund of ₹${amount} could not be processed. Please contact support and we'll fix it.`, `మీ ₹${amount} రీఫండ్ ప్రాసెస్ కాలేదు. దయచేసి సపోర్ట్‌ను సంప్రదించండి, మేము సరి చేస్తాం.`)}
        </p>
      </div>
    )
  }

  return (
    <OrderCardBox title={L(`Refund of ₹${amount}`, `₹${amount} రీఫండ్`)}>
      {refundedAt && <p className="text-[13px] text-gg-muted -mt-2 mb-3">{refundedAt}</p>}
      <OrderSteps steps={steps} current={current} />

      {/* On a buyer cancellation the platform fee is withheld — show it clearly
          so the refund total is never mistaken for the full amount paid. A
          farmer decline refunds in full, so this note is cancel-only. */}
      {order.status === 'cancelled' && (order.platform_fee ?? 0) > 0 && (
        <p className="text-[13px] text-gg-muted leading-snug border-t border-gg-line pt-3 mt-4">
          {L('Platform fee of ', 'రద్దు చేసినప్పుడు ')}
          <b className="font-semibold text-gg-primary">₹{order.platform_fee}</b>
          {L(' is not refunded on a cancellation.', ' ప్లాట్‌ఫామ్ ఫీజు తిరిగి ఇవ్వబడదు.')}
        </p>
      )}

      {order.refund_id && <p className="text-[12px] text-gg-muted break-all border-t border-gg-line pt-3 mt-3">Ref: {order.refund_id}</p>}
    </OrderCardBox>
  )
}
