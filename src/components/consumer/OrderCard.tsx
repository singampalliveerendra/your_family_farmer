'use client'

import WholesaleOrderBadge from '@/components/WholesaleOrderBadge'
import Link from 'next/link'
import { useLang } from '@/lib/LanguageContext'
import { localizeName, localizeUnit } from '@/lib/localizeName'
import { cashDue, isGatewayMethod, refundStatusLabel } from '@/lib/payment'
import { formatQty } from '@/lib/saleStep'
import type { MyReview } from '@/components/consumer/ProduceReviewBox'
import { canGiveFeedback, isOrderCompleted } from '@/lib/orderFeedback'
import { canPayNow } from '@/lib/payPending'
import PayNowButton from '@/components/consumer/PayNowButton'
import { CART_CARD, LeafIcon, PinIcon, TruckIcon } from '@/components/consumer/CartParts'
import { CalendarIcon, HelpIcon, ORDER_PLAIN, ORDER_PRIMARY, OrderLine, OrderTag, StarIcon, plainStatus, statusTone } from '@/components/consumer/OrderParts'

type DeliveryStatus = 'unassigned' | 'assigned' | 'picked_up' | 'out_for_delivery' | 'delivered'

export type ConsumerOrder = {
  id: string
  // 'wholesale' for a "Buy wholesale" line (src/lib/orderType.ts); absent = retail.
  order_type?: 'retail' | 'wholesale' | null
  order_code: string | null
  produce_name: string | null
  produce_listing_id?: string | null
  quantity: number | null
  unit: string | null
  total_price: number | null
  // Platform fee stamped on this row (per item — each row carries its own
  // fee). Withheld — not refunded — when the BUYER cancels, so the cancel modal
  // can preview the deduction.
  platform_fee?: number | null
  pickup_location: string | null
  status: 'pending' | 'approved' | 'declined' | 'cancelled'
  payment_method: string | null
  payment_status: string | null
  // Part-paid COD: what was prepaid online (forfeited on a buyer cancel), and
  // the cash still owed at handover.
  cod_deposit?: number | null
  cod_balance_due?: number | null
  refund_status: string | null
  decline_reason: string | null
  payment_proof_path: string | null
  created_at: string
  // Pickup/delivery date & time the farmer scheduled for this order (null until
  // the farmer sets/confirms it).
  fulfillment_date?: string | null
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
  shipped_at?: string | null
  collected_at?: string | null
  received_at?: string | null
  delivered_at?: string | null
  // The farmer closed it ("Mark as resolved") because the buyer couldn't give
  // the handover code. The closing column is stamped too (src/lib/farmerResolve).
  farmer_resolved_at?: string | null
  // When the buyer acknowledged a declined/cancelled order (moves it to history).
  acknowledged_at?: string | null
  // The buyer's own feedback for this order, if they've left any.
  my_review?: MyReview | null
}

// A completed order — delivered / picked up / received, and not declined or
// cancelled. Feedback on these is published as a public produce rating; feedback
// on any other order is kept private. Same rule as /api/produce-reviews.
export const isCompleted = (o: ConsumerOrder) => isOrderCompleted(o)

// An order is "resolved" once it reaches a terminal state: delivered (home
// delivery), picked up (self-pickup) or received (courier). A farmer-DECLINED
// order is only resolved once the buyer has acknowledged it — until then it
// stays in the Active list with an Acknowledge button so a decline never
// silently drops into history. A buyer-CANCELLED order is resolved straight
// away: the buyer cancelled it themselves, so it goes to their history at once
// (it's the FARMER who now acknowledges that cancellation, on their dashboard).
// Active = everything else still in progress. Shared so the active list and the
// history page agree on where each order belongs.
export const isResolved = (o: ConsumerOrder) =>
  (o.status === 'declined' && !!o.acknowledged_at)
  || o.status === 'cancelled'
  || o.delivery_status === 'delivered'
  || !!o.collected_at
  || !!o.received_at

// A farmer-declined order still waiting on the buyer's acknowledgement. Shown in
// the Active list with an Acknowledge button. A buyer's own cancellation does
// NOT need their acknowledgement — that's resolved on the farmer's side instead.
export const needsAcknowledge = (o: ConsumerOrder) =>
  o.status === 'declined' && !o.acknowledged_at

// The buyer may cancel any time UP TO the point the order is shipped or handed
// over — i.e. while it is still pending OR approved-and-awaiting. Cancel is
// blocked once it has been shipped (farmer shipped it, or a rider has picked it
// up and is in transit) or resolved (picked up / delivered / received). There is
// no time limit — only the order's progress decides. Shared so the card, the
// order detail page and the cancel API all agree.
export const canBuyerCancel = (o: {
  status: 'pending' | 'approved' | 'declined' | 'cancelled'
  shipped_at?: string | null
  collected_at?: string | null
  received_at?: string | null
  delivery_status?: DeliveryStatus | null
}) =>
  // Only while still pending — once the farmer approves, the delivery/pickup
  // date is set and the order is locked (matches the cancel API). The remaining
  // guards are belt-and-braces: a pending order should never carry them.
  o.status === 'pending'
  && !o.shipped_at
  && !o.collected_at
  && !o.received_at
  && o.delivery_status !== 'picked_up'
  && o.delivery_status !== 'out_for_delivery'
  && o.delivery_status !== 'delivered'

export default function OrderCard({
  order,
  onComplaint,
  onFeedback,
  onAcknowledge,
  onConfirmReceipt,
  onCancel,
  onPaid,
  busy = false,
}: {
  order: ConsumerOrder
  onComplaint: (orderCode: string) => void
  onFeedback?: (order: ConsumerOrder) => void
  // Acknowledge a declined/cancelled order (moves it to history).
  onAcknowledge?: (order: ConsumerOrder) => void
  // Confirm a shipped order was delivered/received.
  onConfirmReceipt?: (order: ConsumerOrder) => void
  // Cancel a still-pending order (opens the reason modal in the parent).
  onCancel?: (order: ConsumerOrder) => void
  // A Pay Now payment went through — the parent refetches the list.
  onPaid?: () => void
  // The parent is mid-request for this card (disables the action buttons).
  busy?: boolean
}) {
  const { tx, lang, L } = useLang()
  const reviewed = Boolean(order.my_review)
  const completed = isCompleted(order)
  const awaitingAck = needsAcknowledge(order)
  // The buyer confirms delivery themselves, once the farmer has marked the order
  // shipped — for every farmer-fulfilled type (self-pickup, courier, farmer-
  // shipped home delivery). Rider home deliveries never set shipped_at (the rider
  // closes them at the door), so they're naturally excluded here.
  const canConfirmReceipt = Boolean(
    onConfirmReceipt
      && order.status !== 'cancelled'
      && order.status !== 'declined'
      && !!order.shipped_at
      && !order.collected_at
      && !order.received_at,
  )
  // A buyer can rate / review an order in any status. Only a completed order's
  // rating goes public; the rest is private feedback (see src/lib/orderFeedback).
  const canFeedback = Boolean(onFeedback && canGiveFeedback(order))
  // Buyer may cancel any time before the order is shipped or handed over
  // (pending or approved-and-awaiting). Shared rule with the detail page + API.
  const canCancel = Boolean(onCancel && canBuyerCancel(order))

  const deliveryStatusLabel = (s: DeliveryStatus | null | undefined) => {
    switch (s) {
      case 'assigned': return L('Rider assigned', 'రైడర్ కేటాయించబడ్డారు')
      case 'picked_up': return L('Picked up', 'తీసుకున్నారు')
      case 'out_for_delivery': return L('Out for delivery', 'డెలివరీకి బయలుదేరారు')
      case 'delivered': return L('Delivered', 'డెలివరీ అయింది')
      default: return L('Waiting for rider', 'రైడర్ కోసం వేచి ఉంది')
    }
  }

  // Home-delivery status line. With a rider assigned it's the rider flow; with
  // no rider it's farmer-shipped, so we show the Shipped → Received progress.
  const homeDeliveryLabel = () => {
    const ds = order.delivery_status
    const riderAssigned = ds != null && ds !== 'unassigned'
    if (riderAssigned) return deliveryStatusLabel(ds)
    if (order.received_at) return L('Delivered', 'డెలివరీ అయింది')
    if (order.shipped_at) return L('On the way', 'దారిలో ఉంది')
    return L('Preparing your order', 'ఆర్డర్ సిద్ధం చేస్తున్నారు')
  }

  const statusLabel = (s: string) =>
    s === 'approved' ? tx.statusConfirmed
      : s === 'declined' ? tx.statusDeclined
      : s === 'cancelled' ? tx.statusCancelled
      : tx.statusPending

  const paymentBadge = () => {
    // Part-paid COD: the deposit is in and the rest is owed in cash. Tell the
    // buyer the exact figure so they have it ready when the rider knocks.
    const due = cashDue(order)
    if (due > 0) {
      return {
        label: L(`₹${due} cash on delivery`, `డెలివరీకి ₹${due} నగదు`),
        tone: 'wait' as const,
      }
    }
    if (!order.payment_method || order.payment_method === 'cod') return null
    // Not paid yet — the Pay Now button below takes the payment (2026-11-13).
    if (canPayNow(order)) {
      return order.payment_status === 'failed'
        ? { label: L('Payment failed', 'చెల్లింపు విఫలమైంది'), tone: 'bad' as const }
        : { label: L('Payment pending', 'చెల్లింపు పెండింగ్'), tone: 'wait' as const }
    }
    // Online payments go through the gateway (Cashfree; Razorpay before 2026-09-18).
    if (isGatewayMethod(order.payment_method) && order.payment_status === 'paid') {
      return { label: L('Paid online', 'ఆన్‌లైన్ చెల్లించారు'), tone: 'ok' as const }
    }
    // Manual UPI is retired — legacy UPI orders show no pay prompt.
    return null
  }

  const badge = paymentBadge()

  // The card is a link to the order; its buttons must not follow it.
  const act = (fn: () => void) => (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); fn() }
  const when = (iso: string, year = false) => new Date(iso).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', ...(year ? { year: 'numeric' as const } : {}), hour: '2-digit', minute: '2-digit',
  })
  const fee = order.platform_fee ?? 0
  const small = 'flex-1 min-h-[44px] px-1 flex items-center justify-center gap-1.5 text-[13px] font-semibold leading-tight text-center active:bg-gg-surface-low disabled:opacity-50'

  return (
    <Link href={`/consumer/orders/${order.id}`} className="block">
      <article className={`${CART_CARD} overflow-hidden active:bg-gg-surface-low`}>
        <div className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="gg-serif text-[18px] font-semibold text-gg-primary leading-tight break-words">
                {localizeName(order.produce_name, lang) || '—'}
              </h2>
              <p className="text-[13px] text-gg-muted mt-1">
                {formatQty(order.quantity)} {localizeUnit(order.unit || 'kg', lang)}
                {order.order_code ? ` · ${order.order_code}` : ''}
              </p>
            </div>
            <div className="flex-shrink-0 max-w-[45%] text-right">
              <OrderTag tone={statusTone(order.status)}>{plainStatus(statusLabel(order.status))}</OrderTag>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 empty:hidden">
            <WholesaleOrderBadge order={order} audience="buyer" />
            {badge && <OrderTag tone={badge.tone}>{badge.label}</OrderTag>}
            {order.refund_status && order.refund_status !== 'failed' && (
              <OrderTag tone="info">{L(refundStatusLabel(order.refund_status).en, refundStatusLabel(order.refund_status).te)}</OrderTag>
            )}
            {order.refund_status === 'failed' && <OrderTag tone="bad">{L('Refund failed', 'రీఫండ్ విఫలమైంది')}</OrderTag>}
          </div>

          <div className="space-y-2">
            {order.delivery_type === 'home_delivery' ? (
              <OrderLine icon={<TruckIcon />}>{L('Home delivery', 'హోమ్ డెలివరీ')} · <b className="font-semibold">{homeDeliveryLabel()}</b></OrderLine>
            ) : order.pickup_location ? (
              <OrderLine icon={<PinIcon />}>{tx.pickedUpAt}: {order.pickup_location}</OrderLine>
            ) : null}

            {/* When to expect it. Hidden once declined/cancelled. */}
            {order.fulfillment_date && order.status !== 'declined' && order.status !== 'cancelled' && (
              <OrderLine icon={<CalendarIcon />}>
                {order.delivery_type === 'home_delivery' ? L('Delivery', 'డెలివరీ') : L('Pickup', 'పికప్')}: <b className="font-semibold">{when(order.fulfillment_date, true)}</b>
              </OrderLine>
            )}

            {order.farmer && (
              <OrderLine icon={<LeafIcon />}>{L(`From ${order.farmer.name} · ${order.farmer.village}`, `${order.farmer.name} · ${order.farmer.village} నుండి`)}</OrderLine>
            )}

            {order.farmer_resolved_at && order.status === 'approved' && (
              <p className="text-[13px] font-semibold text-gg-success leading-snug">
                {L('Marked completed by the farmer', 'రైతు పూర్తయినట్లు గుర్తించారు')} · {when(order.farmer_resolved_at)}
              </p>
            )}
          </div>

          {/* Decline reason — shown only when farmer declined */}
          {order.status === 'declined' && order.decline_reason && (
            <p className="bg-red-50 text-red-900 rounded-xl px-3 py-2.5 text-[14px] leading-snug">
              <b className="font-semibold">{L('Reason', 'కారణం')}:</b> {order.decline_reason}
            </p>
          )}

          {/* Refund message — shown when a paid order was declined */}
          {order.status === 'declined' && order.refund_status === 'initiated' && (
            <p className="bg-gg-sage text-gg-primary rounded-xl px-3 py-2.5 text-[14px] leading-snug">
              {L(
                `Your payment of Rs.${order.total_price ?? 0} will be refunded to your account in 3-5 business days`,
                `మీ చెల్లింపు Rs.${order.total_price ?? 0} 3-5 పని దినాలలో తిరిగి వస్తుంది`,
              )}
            </p>
          )}

          {/* What it cost: item price + the platform fee on this order. */}
          <div className="border-t border-gg-line pt-3 flex items-end justify-between gap-3">
            <p className="text-[12px] text-gg-muted leading-snug">
              {when(order.created_at, true)}
              <br />
              {L('Item', 'వస్తువు')} ₹{order.total_price ?? 0} + {L('Platform fee', 'ప్లాట్‌ఫామ్ ఫీజు')} ₹{fee}
            </p>
            <p className="text-right flex-shrink-0">
              <span className="block text-[12px] text-gg-muted leading-tight">{L('Total', 'మొత్తం')}</span>
              <span className="text-[18px] font-bold text-gg-primary tabular-nums leading-tight">₹{(order.total_price ?? 0) + fee}</span>
            </p>
          </div>

          {/* Pay Now — online payment still pending or failed (2026-11-13). */}
          {canPayNow(order) && (
            <PayNowButton orderId={order.id} onPaid={onPaid} compact />
          )}

          {/* Confirm delivery — once the farmer marked it shipped, the buyer
              taps this to close the order. */}
          {canConfirmReceipt && (
            <button type="button" disabled={busy} onClick={act(() => onConfirmReceipt!(order))} className={ORDER_PRIMARY}>
              {busy ? '…' : order.delivery_type === 'self_pickup' || !order.delivery_type ? L('Mark as Picked up', 'తీసుకున్నారు') : L('Mark as Delivered', 'డెలివరీ అయింది')}
            </button>
          )}

          {/* Acknowledge — a declined order the buyer hasn't seen yet. Tapping
              it moves the order to history. */}
          {awaitingAck && onAcknowledge && (
            <button type="button" disabled={busy} onClick={act(() => onAcknowledge(order))} className={ORDER_PLAIN}>
              {busy ? '…' : L('Acknowledge — move to history', 'గుర్తించాను — చరిత్రకు తరలించు')}
            </button>
          )}
        </div>

        {/* Complaint, feedback and cancel open sheets in the parent. */}
        <div className="border-t border-gg-line flex divide-x divide-gg-line">
          <button type="button" onClick={act(() => onComplaint(order.order_code ?? ''))} className={`${small} text-gg-primary`}>
            <HelpIcon size={16} />{L('Complaint', 'ఫిర్యాదు')}
          </button>
          {canFeedback && (
            <button type="button" onClick={act(() => onFeedback!(order))} className={`${small} ${reviewed ? 'text-gg-success' : 'text-gg-primary'}`}>
              <StarIcon size={16} />
              {reviewed
                ? L('Feedback given', 'అభిప్రాయం ఇచ్చారు')
                : completed ? L('Rate harvest', 'రేటింగ్ ఇవ్వండి') : L('Feedback', 'అభిప్రాయం')}
            </button>
          )}
          {/* Cancel — only while still pending; opens the reason sheet. */}
          {canCancel && (
            <button type="button" disabled={busy} onClick={act(() => onCancel!(order))} className={`${small} text-red-700`}>
              {busy ? '…' : L('Cancel order', 'ఆర్డర్ రద్దు')}
            </button>
          )}
        </div>
      </article>
    </Link>
  )
}
