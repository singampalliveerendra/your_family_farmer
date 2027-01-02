'use client'

import WholesaleOrderBadge from '@/components/WholesaleOrderBadge'
import { useState, type ReactNode } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { useFarmerRiders } from '@/lib/farmer-riders'
import {
  type DeliveryStatus,
  farmerDeliveryStage,
  formatStageAt,
  isRiderFlow,
} from '@/lib/delivery'
import { isOrderPaid, isPaymentClaimed as isPaymentClaimed_, farmerPaymentBadge, type PaymentBadge } from '@/lib/payment'
import { harvestClock } from '@/lib/harvest'
import { formatHarvestDate } from '@/lib/harvestSchedule'
import { canFarmerResolve } from '@/lib/farmerResolve'
import { TruckIcon } from '@/components/consumer/CartParts'
import { CallIcon, OrderTag, plainStatus, ReceiptIcon, type OrderTone } from '@/components/consumer/OrderParts'
import { BTN_OUTLINE, BTN_PRIMARY, BTN_SAGE, BTN_TEXT, SELLER_CARD, SELLER_ERROR, SELLER_INPUT, SELLER_LABEL, SELLER_NOTE, rupees } from './SellerParts'
import { OrderBox, OrderLinkButton, OrderSummary } from './SellerOrderParts'
import ResolveOrderButton, { type ResolvedFields } from './ResolveOrderButton'

// Re-exported so existing importers keep working; the flow itself lives in
// @/lib/delivery, shared with the farmer order-detail page.
export type { DeliveryStatus }

type HarvestRef = { harvested_at: string; shelf_life_days?: number | null }

// Shared farmer-side order shape. Superset of the columns the dashboard and the
// Orders page each fetch, so the same card renders on both.
export type FarmerOrder = {
  id: string
  farmer_id: string
  order_code?: string | null
  produce_listing_id: string | null
  // The specific harvest this order was placed against (harvest-as-product). Lets
  // the farmer see which pick the order is for, and gates the pickup/delivery
  // time to be at/after the harvest time. Embedded from the orders query.
  harvest_id?: string | null
  // PostgREST may hand back a to-one embed as an object or a single-element array.
  harvest?: HarvestRef | HarvestRef[] | null
  produce_name: string | null
  quantity: number | null
  unit: string | null
  total_price: number | null
  // Delivery + platform fees stamped on this row (cart's first row carries them,
  // 0 on the rest). Refunded IN FULL along with the produce price when the FARMER
  // declines, so the decline sheet can preview the buyer's total refund.
  delivery_fee?: number | null
  platform_fee?: number | null
  buyer_name: string | null
  buyer_phone: string | null
  pickup_location: string | null
  pickup_phone?: string | null
  status: 'pending' | 'approved' | 'declined' | 'cancelled'
  payment_method?: string | null
  payment_status: string | null
  // Part-paid COD. cod_deposit is what the buyer already paid online (and
  // forfeits on cancel); cod_balance_due is the cash still owed at handover.
  cod_deposit?: number | null
  cod_balance_due?: number | null
  utr_number?: string | null
  decline_reason: string | null
  refund_status?: string | null
  refund_amount?: number | null
  refunded_at?: string | null
  created_at: string
  delivery_type?: 'self_pickup' | 'home_delivery' | 'courier' | null
  /** Cargo parcel (2026-11-10): the service the buyer picked, and who pays it. */
  cargo_service?: string | null
  cargo_paid_by?: 'farmer' | 'buyer' | null
  delivery_status?: DeliveryStatus | null
  delivery_boy_id?: string | null
  // Rider-flow milestones, stamped by the rider's own routes (never by the
  // farmer): accept → assigned_at, pickup → picked_up_at, out-for-delivery →
  // out_for_delivery_at, deliver → delivered_at. The farmer's shipped_at /
  // received_at stay null on a rider order, so these are the only timestamps
  // that tell the farmer where their produce actually is.
  assigned_at?: string | null
  picked_up_at?: string | null
  out_for_delivery_at?: string | null
  delivered_at?: string | null
  fulfillment_date?: string | null
  collected_at?: string | null
  shipped_at?: string | null
  received_at?: string | null
  // When the farmer acknowledged a buyer-cancelled order (moves it to history).
  acknowledged_at?: string | null
  // Reason the farmer gave when changing the pickup/delivery date after approval
  // (shown to the buyer). Optional — column may not exist before its migration.
  reschedule_reason?: string | null
  rescheduled_at?: string | null
  // Pre-order: the buyer paid for produce whose harvest had already run out and
  // agreed to wait for the next pick, which is the one this order is filled
  // from. No stock was taken, so nothing is reserved — approving it is the
  // farmer's promise to pick it, and declining refunds the buyer in full.
  // Optional: the columns may not exist before scripts/preorder-migration.sql.
  is_preorder?: boolean | null
  // The farmer ordered this from themselves (src/lib/selfOrder.ts).
  is_self_order?: boolean | null
  // 'wholesale' for a "Buy wholesale" line (src/lib/orderType.ts); absent = retail.
  order_type?: 'retail' | 'wholesale' | null
  preorder_expected_date?: string | null
  // The farmer closed it with "Mark as resolved" instead of the buyer's code
  // (src/lib/farmerResolve.ts). The closing column is stamped as well.
  farmer_resolved_at?: string | null
}

// An approved order is "resolved" (and so leaves the farmer's active list) once:
//   self_pickup   → the buyer collected it (collected_at set)
//   courier       → the buyer confirmed receipt (received_at set); note a
//                   shipped-but-unreceived courier order stays active
//   home_delivery → rider flow: the rider delivered it (delivery_status
//                   'delivered'); farmer-ships flow: the buyer confirmed
//                   receipt (received_at set)
export function isResolved(o: FarmerOrder): boolean {
  // A buyer-cancelled order is NOT resolved until the farmer acknowledges it.
  // Until then it stays in the active list so the farmer sees the cancellation
  // instead of it silently dropping into history. Once acknowledged, it's done.
  if (o.status === 'cancelled') return !!o.acknowledged_at
  if (o.status !== 'approved') return false
  if (o.delivery_type === 'home_delivery') return o.delivery_status === 'delivered' || !!o.received_at
  if (o.delivery_type === 'courier') return !!o.received_at
  return !!o.collected_at
}

export default function OrderCard({
  order,
  processing,
  processingPaid,
  onApprove,
  onDecline,
  onAcknowledge,
  onMarkPaid,
  onUpdatePaymentStatus,
  onSetFulfillmentDate,
  onMarkShipped,
  onConfirmPickup,
  onConfirmDelivery,
  onResolved,
}: {
  order: FarmerOrder
  processing: boolean
  processingPaid: boolean
  onApprove: (date: string) => void
  onDecline: () => void
  onAcknowledge: () => void
  onMarkPaid: () => void
  onUpdatePaymentStatus: (status: 'completed' | 'failed' | 'pending') => void
  // For a pending order, called with just the date (the gate to approval). For
  // an already-approved order, a reason is required and passed too — the buyer
  // sees it, so a date change is never silent.
  onSetFulfillmentDate: (date: string, reason?: string) => void
  // Courier / farmer-driven home delivery is marked Shipped (trust-based
  // dispatch), and the BUYER confirms receipt. A SELF-PICKUP is closed by the
  // farmer entering the buyer's 4-digit handover code (onConfirmPickup) — the
  // buyer reads it off their order page at collection. Returns an error message
  // to show inline, or null on success.
  onMarkShipped: () => void
  onConfirmPickup: (otp: string) => Promise<string | null>
  // Farmer-driven home delivery / courier: after marking Shipped, the farmer
  // types the buyer's code at the door to close the order (received_at).
  onConfirmDelivery: (otp: string) => Promise<string | null>
  // The buyer couldn't give the code but the produce changed hands: the farmer
  // closes the order themselves. Called with the fields the server stamped.
  onResolved?: (fields: ResolvedFields) => void
}) {
  const { tx, L } = useLang()
  const isDelivery = order.delivery_type === 'home_delivery'
  const isCourier = order.delivery_type === 'courier'
  const isPickup = !isDelivery && !isCourier
  const isShipped = !!order.shipped_at
  // When the farmer marked it shipped — shown next to the "Shipped" banner so
  // they can see how long the order has been in transit.
  const shippedAtLabel = order.shipped_at
    ? new Date(order.shipped_at).toLocaleString('en-IN', {
        weekday: 'short', day: 'numeric', month: 'short',
        hour: '2-digit', minute: '2-digit',
      })
    : null
  // A home delivery is in the rider flow once a rider is assigned (delivery
  // status moved past 'unassigned'). Those stay rider-closed; home deliveries
  // with no rider are farmer-shipped, so the farmer marks them Shipped.
  const riderAssigned = isRiderFlow(order)
  const isApproved = order.status === 'approved'
  // Stored as a full timestamp (timestamptz ISO). The schedule carries a time,
  // not just a date, so the picker is a datetime-local.
  const fulfillmentDate = order.fulfillment_date ?? ''
  // A stored UTC ISO string → the yyyy-MM-ddThh:mm LOCAL shape datetime-local
  // wants; and the reverse (local input → UTC ISO for storage).
  const toLocalInput = (iso: string) => {
    if (!iso) return ''
    const d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
    return d.toISOString().slice(0, 16)
  }
  const localToIso = (local: string) => {
    if (!local) return ''
    const d = new Date(local)
    return isNaN(d.getTime()) ? '' : d.toISOString()
  }
  // The harvest this order is against (embed may be an object or 1-el array).
  const harvestRef = Array.isArray(order.harvest) ? order.harvest[0] : order.harvest
  const harvestAt = harvestRef?.harvested_at ?? ''
  // A pickup/delivery can't be scheduled before the produce is harvested, so the
  // chosen date-time must be at/after the harvest time.
  const isAfterHarvest = (iso: string) =>
    !harvestAt || (!!iso && new Date(iso).getTime() >= new Date(harvestAt).getTime())

  // Local (not UTC) "now" so the picker still allows today in IST evenings. This
  // is the ONLY hard floor on the picker (no past pickups). The harvest-time
  // constraint is deliberately NOT baked into `min`: a native min silently clamps
  // an earlier pick up to the harvest time, so the farmer never learns why their
  // date "jumped". Instead we let them choose freely and surface isAfterHarvest()
  // as an inline validation message (the confirm button stays disabled meanwhile).
  const [nowLocalMin] = useState(() => {
    const d = new Date()
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
    return d.toISOString().slice(0, 16)
  })

  // Error shown when the farmer tries to schedule before the harvest.
  const [dateError, setDateError] = useState('')

  // Reschedule editor state for an APPROVED order: the date is read-only until
  // the farmer taps "Change date", which reveals a date picker + a required
  // reason that the buyer will see.
  const [editingDate, setEditingDate] = useState(false)
  const [newDate, setNewDate] = useState(fulfillmentDate)
  const [rescheduleReason, setRescheduleReason] = useState('')

  // Handover-code entry. The farmer types the buyer's 4-digit code at handover;
  // a match closes the order — collected_at for self-pickup (onConfirmPickup),
  // received_at for farmer-driven delivery (onConfirmDelivery). Only one code
  // form ever renders at a time, so the state is shared. Wrong code shows inline.
  const [pickupOtp, setPickupOtp] = useState('')
  const [pickupErr, setPickupErr] = useState<string | null>(null)
  const submitCode = async (handler: (otp: string) => Promise<string | null>) => {
    setPickupErr(null)
    const err = await handler(pickupOtp)
    if (err) setPickupErr(err)
    else setPickupOtp('')
  }

  const timeAgo = (ts: string) => {
    const diff = Date.now() - new Date(ts).getTime()
    const mins = Math.floor(diff / 60000)
    if (mins < 1) return L('just now', 'ఇప్పుడే')
    if (mins < 60) return L(`${mins}m ago`, `${mins} ని క్రితం`)
    const hrs = Math.floor(mins / 60)
    if (hrs < 24) return L(`${hrs}h ago`, `${hrs} గం క్రితం`)
    const days = Math.floor(hrs / 24)
    return L(`${days}d ago`, days === 1 ? '1 రోజు క్రితం' : `${days} రోజుల క్రితం`)
  }

  const isCod = !order.payment_method || order.payment_method === 'cod'
  const isUpi = order.payment_method === 'upi'
  const isPaid = isOrderPaid(order.payment_status)
  const isPaymentClaimed = isPaymentClaimed_(order.payment_status)
  // Paid / deposit (part-paid COD: the buyer forfeits it if they walk away) /
  // buyer-says-paid / failed / pending — see farmerPaymentBadge.
  const paymentBadge = farmerPaymentBadge(order)

  const harvestError = L('Pickup/delivery must be after the harvest time.', 'పికప్/డెలివరీ కోత సమయం తర్వాత ఉండాలి.')
  const tags = (
    <>
      {order.is_preorder && <PreorderBadge expectedDate={order.preorder_expected_date} />}
      {order.is_self_order && <OrderTag tone="info">{L('Your own order', 'మీ సొంత ఆర్డర్')}</OrderTag>}
      <WholesaleOrderBadge order={order} audience="farmer" />
    </>
  )

  // Buyer cancelled this order. It doesn't need the approve/decline/fulfillment
  // machinery — just a clear "cancelled by buyer" notice and an Acknowledge tap
  // that moves it out of the active list and into Order History.
  if (order.status === 'cancelled') {
    return (
      <article className={`${SELLER_CARD} space-y-3`}>
        <OrderSummary
          order={order}
          when={timeAgo(order.created_at)}
          status={<OrderTag tone="bad">{L('Cancelled by buyer', 'కొనుగోలుదారు రద్దు చేశారు')}</OrderTag>}
          tags={tags}
          struck
        />
        {order.decline_reason && (
          <OrderBox tone="bad" title={L('Reason', 'కారణం')}>{order.decline_reason}</OrderBox>
        )}
        <div className="flex gap-2">
          <OrderLinkButton href={`/farmer/dashboard/orders/${order.id}`}>{L('Full details', 'పూర్తి వివరాలు')}</OrderLinkButton>
        </div>
        <button type="button" onClick={onAcknowledge} disabled={processing} className={`${BTN_PRIMARY} w-full`}>
          {processing ? '…' : L('OK, move to history', 'సరే, చరిత్రకు తరలించు')}
        </button>
      </article>
    )
  }

  const shippedNote = (
    <p className="flex items-start gap-2 font-semibold">
      <span aria-hidden className="mt-px flex-shrink-0"><TruckIcon /></span>
      <span>
        {L('Shipped — on the way', 'షిప్ అయింది — దారిలో')}
        {shippedAtLabel && <span className="block text-[13px] font-normal">{L('Shipped on', 'షిప్ చేసిన తేదీ')} {shippedAtLabel}</span>}
      </span>
    </p>
  )

  return (
    <article className={`${SELLER_CARD} space-y-3`}>
      <OrderSummary
        order={order}
        when={timeAgo(order.created_at)}
        status={!isApproved
          ? <OrderTag tone="wait">{L('Pending', 'పెండింగ్')}</OrderTag>
          : isShipped
            ? <OrderTag tone="ok">{L('Shipped', 'షిప్ చేశారు')}</OrderTag>
            : <OrderTag tone="ok">{L('Approved', 'ఆమోదించారు')}</OrderTag>}
        // Payment is on every order — orders can be placed unpaid, and the
        // farmer should not have to open each one to find out.
        tags={<><PaymentStatusBadge badge={paymentBadge} />{tags}</>}
      >
        {/* Platform fee collected on this order (goes to the platform, not the
            farmer; ₹0 when none applied) + the total the buyer pays. */}
        <p className={SELLER_NOTE}>
          {L('Platform fee', 'ప్లాట్‌ఫామ్ ఫీజు')} {rupees(order.platform_fee ?? 0)}
          {' · '}
          {L('Buyer pays', 'కొనుగోలుదారు చెల్లించేది')} {rupees((order.total_price ?? 0) + (order.platform_fee ?? 0))}
        </p>
      </OrderSummary>

      <div className="flex gap-2">
        <OrderLinkButton href={`/farmer/dashboard/orders/${order.id}`}>{L('Full details', 'పూర్తి వివరాలు')}</OrderLinkButton>
        <OrderLinkButton href={`/farmer/dashboard/orders/${order.id}/receipt`} icon={<ReceiptIcon />}>{L('Receipt', 'రసీదు')}</OrderLinkButton>
      </div>

      {order.delivery_type === 'home_delivery' && <DeliveryTagForFarmer order={order} />}

      {/* Cargo parcel: how to send it — the buyer picked this service. */}
      {order.delivery_type === 'courier' && order.cargo_service && (
        <OrderBox title={`${L('Send by cargo', 'కార్గోలో పంపండి')}: ${order.cargo_service}`}>
          {order.cargo_paid_by === 'farmer'
            ? L('You pay the cargo (prepaid) — free for the buyer.', 'కార్గో ఖర్చు మీరే ముందుగా చెల్లిస్తారు — కొనుగోలుదారుకు ఉచితం.')
            : L('Book it ToPay — the buyer pays the cargo company on delivery.', 'ToPay గా బుక్ చేయండి — డెలివరీ సమయంలో కొనుగోలుదారు కార్గో కంపెనీకి చెల్లిస్తారు.')}
        </OrderBox>
      )}

      {/* Which harvest this order is against, so the farmer knows exactly which
          pick to prepare. */}
      {harvestAt && (
        <OrderBox title={L('Against harvest', 'ఈ కోతకు')}>
          {harvestClock(harvestAt, L)} · {new Date(harvestAt).toLocaleString('en-IN', {
            day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
          })}
        </OrderBox>
      )}

      {/* Pickup / delivery date. */}
      <div className="border-t border-gg-line/60 pt-3">
        {!isApproved ? (
          // Pending: the date is the gate to approval — the farmer picks it,
          // then confirms below. No reason needed for the first choice. It must
          // be at/after the harvest time (can't schedule before it's picked).
          <>
            <label htmlFor={`when-${order.id}`} className={SELLER_LABEL}>{isPickup ? tx.pickupDateLabel : tx.deliveryDateLabel}</label>
            <input
              id={`when-${order.id}`}
              type="datetime-local"
              value={toLocalInput(fulfillmentDate)}
              min={nowLocalMin}
              onChange={(e) => {
                const iso = localToIso(e.target.value)
                if (iso && !isAfterHarvest(iso)) {
                  setDateError(harvestError)
                  return
                }
                setDateError('')
                onSetFulfillmentDate(iso)
              }}
              className={`${SELLER_INPUT} min-w-0`}
            />
          </>
        ) : !editingDate ? (
          // Approved: the date is locked (read-only). Changing it is a
          // deliberate action that requires a reason the buyer will see.
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={SELLER_NOTE}>{isPickup ? tx.pickupDateLabel : tx.deliveryDateLabel}</p>
              <p className="mt-0.5 text-[15px] font-semibold leading-snug text-gg-primary">
                {fulfillmentDate
                  ? new Date(fulfillmentDate).toLocaleString('en-IN', {
                      weekday: 'short', day: 'numeric', month: 'short',
                      hour: '2-digit', minute: '2-digit',
                    })
                  : '—'}
              </p>
              {fulfillmentDate && !isShipped && (
                <p className={`${SELLER_NOTE} mt-0.5`}>{isPickup ? tx.awaitingPickup : tx.awaitingDelivery}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => { setNewDate(fulfillmentDate); setRescheduleReason(''); setEditingDate(true) }}
              disabled={processing}
              className={`${BTN_TEXT} flex-shrink-0 underline underline-offset-4`}
            >
              {L('Change date', 'తేదీ మార్చండి')}
            </button>
          </div>
        ) : (
          // Reschedule editor: new date + a required reason for the buyer.
          <div className="space-y-2.5">
            <label htmlFor={`new-${order.id}`} className={SELLER_LABEL}>{isPickup ? tx.pickupDateLabel : tx.deliveryDateLabel}</label>
            <input
              id={`new-${order.id}`}
              type="datetime-local"
              value={toLocalInput(newDate)}
              min={nowLocalMin}
              onChange={(e) => {
                const iso = localToIso(e.target.value)
                setNewDate(iso)
                setDateError(iso && !isAfterHarvest(iso) ? harvestError : '')
              }}
              className={`${SELLER_INPUT} min-w-0`}
            />
            <textarea
              value={rescheduleReason}
              onChange={(e) => setRescheduleReason(e.target.value.slice(0, 200))}
              rows={2}
              aria-label={L('Reason for the new date', 'కొత్త తేదీకి కారణం')}
              placeholder={L('Reason for the new date (the buyer will see this)', 'కొత్త తేదీకి కారణం (కొనుగోలుదారు చూస్తారు)')}
              className={`${SELLER_INPUT} resize-none`}
            />
            {newDate && newDate !== fulfillmentDate && !rescheduleReason.trim() && (
              <p className={SELLER_NOTE}>{L('Add a reason so the buyer knows why.', 'కొనుగోలుదారుకు కారణం తెలియజేయండి.')}</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { setEditingDate(false); setDateError('') }} className={BTN_OUTLINE}>{tx.cancelBtn}</button>
              <button
                type="button"
                disabled={processing || !newDate || !rescheduleReason.trim() || newDate === fulfillmentDate || !isAfterHarvest(newDate)}
                onClick={() => {
                  if (!isAfterHarvest(newDate)) {
                    setDateError(harvestError)
                    return
                  }
                  onSetFulfillmentDate(newDate, rescheduleReason.trim()); setEditingDate(false)
                }}
                className={BTN_PRIMARY}
              >
                {L('Save new date', 'కొత్త తేదీ సేవ్')}
              </button>
            </div>
          </div>
        )}
        {dateError && <p role="alert" className={`${SELLER_ERROR} mt-2`}>{dateError}</p>}
      </div>

      {isUpi && isPaymentClaimed && (
        <div className="space-y-2.5">
          <OrderBox tone="warn" title={L('Buyer says they paid by UPI', 'UPI ద్వారా చెల్లించామని కొనుగోలుదారు చెప్పారు')}>
            {L(
              `Open your UPI app and check that ₹${order.total_price ?? '?'} came from ${order.buyer_name || 'the buyer'}.`,
              `మీ UPI యాప్ తెరిచి ${order.buyer_name || 'కొనుగోలుదారు'} నుండి ₹${order.total_price ?? '?'} వచ్చిందో చూడండి.`,
            )}
            {order.utr_number && <span className="mt-1 block">UTR: <span className="font-mono font-semibold break-all">{order.utr_number}</span></span>}
          </OrderBox>
          <button type="button" onClick={() => onUpdatePaymentStatus('completed')} disabled={processingPaid} className={`${BTN_PRIMARY} w-full`}>
            {L('Received & approve', 'అందింది & ఆమోదం')}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => onUpdatePaymentStatus('failed')} disabled={processingPaid} className={BTN_RED}>
              {L('Not received', 'రాలేదు')}
            </button>
            <button type="button" onClick={() => onUpdatePaymentStatus('pending')} disabled={processingPaid} className={BTN_OUTLINE}>
              {L('Pending', 'పెండింగ్')}
            </button>
          </div>
          <p className={SELLER_NOTE}>{tx.receivedApprovesOrderHint}</p>
        </div>
      )}

      {!isApproved ? (
        // Pending: confirming the chosen pickup/delivery date approves the
        // order. The confirm button stays disabled until a date is set.
        <div className="space-y-2">
          {!fulfillmentDate && !(isUpi && isPaymentClaimed) && <p className={SELLER_NOTE}>{tx.chooseDateToApprove}</p>}
          {!(isUpi && isPaymentClaimed) && (
            <button
              type="button"
              onClick={() => {
                if (!isAfterHarvest(fulfillmentDate)) {
                  setDateError(harvestError)
                  return
                }
                onApprove(fulfillmentDate)
              }}
              disabled={processing || !fulfillmentDate || !isAfterHarvest(fulfillmentDate)}
              className={`${BTN_PRIMARY} w-full`}
            >
              {processing ? tx.approving : plainStatus(isPickup ? tx.confirmPickupDate : tx.confirmDeliveryDate)}
            </button>
          )}
          <button type="button" onClick={onDecline} disabled={processing} className={`${BTN_RED} w-full`}>
            {processing ? tx.declining : tx.decline}
          </button>
        </div>
      ) : isDelivery && riderAssigned ? (
        // Approved home-delivery in the rider flow: the date is set and agreed,
        // so the farmer can no longer decline. The rider closes it at the door.
        <OrderBox>{L('Approved — a rider will collect and deliver this order.', 'ఆమోదించబడింది — రైడర్ ఈ ఆర్డర్‌ను తీసుకొని డెలివరీ చేస్తారు.')}</OrderBox>
      ) : isShipped ? (
        isDelivery ? (
          // Shipped HOME DELIVERY: the farmer does NOT confirm delivery. A
          // delivery person hands it over, and the CUSTOMER closes the order
          // with "Mark Delivered" from their own order page.
          <OrderBox>
            {shippedNote}
            <p className="mt-2">{L('The customer will confirm delivery from their order page.', 'కస్టమర్ వారి ఆర్డర్ పేజీ నుండి డెలివరీని ధృవీకరిస్తారు.')}</p>
          </OrderBox>
        ) : (
          // Shipped COURIER: the farmer types the buyer's 4-digit code at
          // handover to close the order (received_at) — verified handover, same
          // as self-pickup. Home delivery is handled above (no farmer code).
          <CodeBox
            above={shippedNote}
            title={L('Enter the customer’s code at delivery', 'డెలివరీ సమయంలో కస్టమర్ కోడ్ నమోదు చేయండి')}
            code={pickupOtp}
            onCode={(v) => { setPickupOtp(v); setPickupErr(null) }}
            onConfirm={() => submitCode(onConfirmDelivery)}
            busy={processing}
            error={pickupErr}
          />
        )
      ) : isPickup ? (
        // Approved SELF-PICKUP: the farmer closes the order by entering the
        // buyer's 4-digit handover code (shown only on the buyer's own order
        // page). A match stamps collected_at and resolves the order. There is
        // no "mark picked up" tap — the code proves the customer was actually
        // present to collect, so the farmer can't close it alone.
        <CodeBox
          title={L('Enter the customer’s pickup code', 'కస్టమర్ పికప్ కోడ్ నమోదు చేయండి')}
          code={pickupOtp}
          onCode={(v) => { setPickupOtp(v); setPickupErr(null) }}
          onConfirm={() => submitCode(onConfirmPickup)}
          busy={processing}
          error={pickupErr}
        />
      ) : (
        // Approved courier / farmer-driven home delivery (rider deliveries were
        // handled above). The date is set and agreed, so the farmer can no
        // longer decline — they mark it Shipped (trust-based dispatch); the
        // BUYER then confirms receipt from their order page, which closes it.
        <button type="button" onClick={onMarkShipped} disabled={processing} className={`${BTN_PRIMARY} w-full`}>
          <TruckIcon /> {processing ? '…' : L('Mark shipped', 'షిప్ చేశాను')}
        </button>
      )}

      {isCod && !isPaid && (
        <button type="button" onClick={onMarkPaid} disabled={processingPaid} className={`${BTN_SAGE} w-full`}>
          {processingPaid ? tx.markingPaid : tx.markPaid}
        </button>
      )}
      {/* Fallback close when the buyer can't be reached for the code. Not for
          rider deliveries — the rider closes those (canFarmerResolve). */}
      {isApproved && onResolved && canFarmerResolve(order) && (
        <ResolveOrderButton shop orderId={order.id} isPickup={isPickup} onResolved={onResolved} />
      )}
    </article>
  )
}

const BTN_RED = `${BTN_OUTLINE.replace('text-gg-primary', 'text-red-700').replace('border-gg-line', 'border-red-300')}`

/** The buyer's 4-digit code, typed by the seller at handover. */
function CodeBox({ above, title, code, onCode, onConfirm, busy, error }: {
  above?: ReactNode
  title: string
  code: string
  onCode: (v: string) => void
  onConfirm: () => void
  busy: boolean
  error: string | null
}) {
  const { L } = useLang()
  return (
    <OrderBox>
      {above && <div className="mb-3">{above}</div>}
      <p className="font-semibold">{title}</p>
      <div className="mt-2 flex gap-2">
        <input
          inputMode="numeric"
          pattern="\d*"
          maxLength={4}
          autoComplete="off"
          aria-label={title}
          value={code}
          onChange={(e) => onCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="0000"
          className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-gg-line bg-white text-center text-[20px] font-bold tracking-[0.4em] text-gg-primary placeholder:text-gg-muted/40 focus:border-gg-primary focus:outline-none"
        />
        <button type="button" onClick={onConfirm} disabled={busy || code.length !== 4} className={`${BTN_PRIMARY} px-5`}>
          {busy ? '…' : L('Confirm', 'ధృవీకరించు')}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-red-800">{error}</p>}
      <p className="mt-2 text-[13px] text-gg-muted">{L('Ask the customer to read the 4-digit code from their order page.', 'కస్టమర్‌ను వారి ఆర్డర్ పేజీలోని 4-అంకెల కోడ్ చదవమని అడగండి.')}</p>
    </OrderBox>
  )
}

/* ─── Home-delivery rider tag ──────────────────────────────── */
// What the farmer sees on a home delivery once a rider is in the picture. The
// wording tracks delivery_status, so it says what is actually happening right
// now — an assigned rider is coming to the farm, a picked-up order has already
// left it. (It used to print one fixed "you'll see their contact when assigned"
// line at every stage, which was wrong from the moment a rider accepted.)
//
// Rider contact comes from /api/farmer/orders/riders, not from a direct
// delivery_boys read: that table is service-role only, so the farmer's anon key
// silently gets nothing back — which is exactly why the contact never appeared.
function DeliveryTagForFarmer({ order }: { order: FarmerOrder }) {
  const { L } = useLang()
  const riders = useFarmerRiders()
  const rider = order.delivery_boy_id ? riders[order.id] ?? null : null
  const ds: DeliveryStatus = order.delivery_status ?? 'unassigned'

  // Used inside the explanation lines. Falls back to a neutral noun while the
  // contact fetch is in flight, or when the rider has no name on file, so the
  // sentence still reads properly.
  const who = rider?.name?.trim() || L('The delivery boy', 'డెలివరీ బాయ్')

  const stage = farmerDeliveryStage(order, who, L)
  const atLabel = formatStageAt(stage.at)

  return (
    <OrderBox title={`${L('Home delivery', 'ఇంటికి డెలివరీ')} · ${stage.title}${atLabel ? ` · ${atLabel}` : ''}`}>
      <p>{stage.body}</p>
      {rider && (
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">{rider.name || L('Rider', 'రైడర్')}</p>
            <p className="text-[13px] text-gg-muted">
              {ds === 'assigned'
                ? L('Coming to collect', 'తీసుకెళ్లడానికి వస్తున్నారు')
                : ds === 'delivered'
                  ? L('Completed this delivery', 'ఈ డెలివరీ పూర్తి చేశారు')
                  : L('Carrying your order', 'మీ ఆర్డర్ తీసుకెళ్తున్నారు')}
            </p>
          </div>
          <a href={`tel:${rider.phone}`} className={`${BTN_OUTLINE} flex-shrink-0 whitespace-nowrap`}>
            <CallIcon /> {rider.phone}
          </a>
        </div>
      )}
    </OrderBox>
  )
}

const PAYMENT_TONE: Record<PaymentBadge['tone'], OrderTone> = {
  paid: 'ok',
  deposit: 'info',
  verify: 'wait',
  failed: 'bad',
  pending: 'bad',
}

/** One payment badge per order card. Unpaid reads in red so it stands out in a
 *  long list; paid stays quiet green. Wording lives in farmerPaymentBadge. */
function PaymentStatusBadge({ badge }: { badge: PaymentBadge }) {
  const { L } = useLang()
  return <OrderTag tone={PAYMENT_TONE[badge.tone]}>{plainStatus(L(badge.en, badge.te))}</OrderTag>
}

/**
 * "Pre-order · for 12 Sep" — the one thing that stops a farmer reading a
 * pre-order as an ordinary order they are already short of stock for: nothing
 * was reserved for it, and the produce may not exist on the farm today. The
 * date is the one the buyer was shown when they agreed to wait.
 */
function PreorderBadge({ expectedDate }: { expectedDate?: string | null }) {
  const { L } = useLang()
  const when = formatHarvestDate(expectedDate)
  return (
    <OrderTag tone="wait">
      {L('Pre-order', 'ముందస్తు ఆర్డర్')}{when && <> · {L(`for ${when}`, `${when} కోసం`)}</>}
    </OrderTag>
  )
}
