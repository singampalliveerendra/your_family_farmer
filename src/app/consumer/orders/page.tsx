'use client'

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { useLang } from '@/lib/LanguageContext'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import { supabase } from '@/lib/supabase'
import ComplaintModal from '@/components/consumer/ComplaintModal'
import OrderFeedbackModal from '@/components/consumer/OrderFeedbackModal'
import OrderCard, { ConsumerOrder as Order, isResolved, isCompleted } from '@/components/consumer/OrderCard'
import OrderSearchBox from '@/components/OrderSearchBox'
import { consumerOrderIndex } from '@/lib/orderSearch'
import { useOrderSearch } from '@/lib/useOrderSearch'
import CancelOrderModal, { CancelSuccessSheet } from '@/components/consumer/CancelOrderModal'
import { BasketIcon, CartAlert } from '@/components/consumer/CartParts'
import { LockIcon, ORDER_PLAIN, ORDER_PRIMARY, OrderLoading, OrderNotice, OrdersHeader, OrdersTabs } from '@/components/consumer/OrderParts'

export default function ConsumerOrdersPage() {
  const { tx, L } = useLang()
  const { state, consumer, openAuth } = useConsumerAuth()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Order code the complaint modal is pinned to ('' means a general complaint
  // with no preset). null means the modal is closed.
  const [complaintFor, setComplaintFor] = useState<string | null>(null)
  // Order the feedback sheet is open for (null = closed).
  const [feedbackFor, setFeedbackFor] = useState<Order | null>(null)
  // Order id currently mid-request (acknowledge / confirm receipt).
  const [busyId, setBusyId] = useState<string | null>(null)
  // Order the cancel-reason modal is open for (null = closed) + its busy flag.
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null)
  const [cancelBusy, setCancelBusy] = useState(false)
  // After a successful cancel, show the animated confirmation with the refund
  // breakdown (the platform fee is withheld on a buyer cancel).
  const [cancelledInfo, setCancelledInfo] = useState<{ wasPaid: boolean; refundAmount?: number; platformFeeWithheld?: number; refundFailed?: boolean; refundNeedsCheck?: boolean; depositForfeited?: number } | null>(null)

  // `silent` skips the loading spinner — used by the realtime refetch so a live
  // status change updates the list in the background without a visible flash.
  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setError('')
    const r = await fetch('/api/consumer/orders', { credentials: 'same-origin' }).catch(() => null)
    if (!r) { if (!silent) setError(L('Could not load orders. Check your connection.', 'ఆర్డర్లు లోడ్ కాలేదు. మీ కనెక్షన్ చూడండి.')); setLoading(false); return }
    const json = await r.json().catch(() => ({}))
    if (!r.ok) { if (!silent) setError(json?.error ?? L('Could not load orders.', 'ఆర్డర్లు లోడ్ కాలేదు.')); setLoading(false); return }
    setOrders((json.orders ?? []) as Order[])
    setLoading(false)
  }, [])

  useEffect(() => {
    if (state.status === 'authenticated') {
      void refresh()
    } else if (state.status === 'anonymous') {
      setLoading(false)
    }
  }, [state.status, refresh])

  // Live order status: subscribe to changes on this buyer's own orders so a
  // farmer/rider status update (approved, shipped, delivered, cancelled…) shows
  // up instantly with no refresh. The channel only triggers a refetch; the data
  // still comes from the secure /api/consumer/orders route.
  useEffect(() => {
    if (!consumer?.id) return
    const channel = supabase
      .channel(`consumer_orders_${consumer.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `consumer_id=eq.${consumer.id}` },
        () => { void refresh(true) },
      )
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [consumer?.id, refresh])

  // Safety net for dropped websockets on spotty 4G: refetch when the tab regains focus.
  useEffect(() => {
    if (state.status !== 'authenticated') return
    const refetch = () => { if (document.visibilityState === 'visible') void refresh(true) }
    document.addEventListener('visibilitychange', refetch)
    window.addEventListener('focus', refetch)
    return () => {
      document.removeEventListener('visibilitychange', refetch)
      window.removeEventListener('focus', refetch)
    }
  }, [state.status, refresh])

  // Buyer acknowledges a farmer-declined order — moves it to history.
  const acknowledge = useCallback(async (order: Order) => {
    setBusyId(order.id)
    const r = await fetch(`/api/consumer/orders/${order.id}/acknowledge`, {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => null)
    if (r && r.ok) await refresh()
    else alert(L('Could not update. Please try again.', 'నవీకరించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
    setBusyId(null)
  }, [refresh, L])

  // Buyer confirms a shipped order was delivered/received — moves it to history.
  const confirmReceipt = useCallback(async (order: Order) => {
    if (!window.confirm(L('Confirm you received this order?', 'మీరు ఈ ఆర్డర్‌ను అందుకున్నారా?'))) return
    setBusyId(order.id)
    const r = await fetch(`/api/consumer/orders/${order.id}/received`, {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => null)
    if (r && r.ok) await refresh()
    else alert(L('Could not confirm. Please try again.', 'ధృవీకరించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
    setBusyId(null)
  }, [refresh, L])

  // Buyer cancels a still-pending order with an optional reason. On success the
  // order becomes 'cancelled' (and any paid amount is refunded by the backend),
  // then it surfaces on the farmer's dashboard for them to acknowledge.
  const cancelOrder = useCallback(async (reason: string) => {
    if (!cancellingOrder) return
    setCancelBusy(true)
    const r = await fetch(`/api/consumer/orders/${cancellingOrder.id}/cancel`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }).catch(() => null)
    const json = r ? await r.json().catch(() => ({})) : null
    if (r && r.ok) {
      // A paid order is refunded automatically — drives the refund note.
      const wasPaid = ['paid', 'completed', 'payment_claimed', 'pending_confirmation'].includes(
        cancellingOrder.payment_status ?? '',
      )
      setCancellingOrder(null)
      setCancelledInfo({
        wasPaid,
        refundAmount: typeof json?.refundAmount === 'number' ? json.refundAmount : undefined,
        platformFeeWithheld: typeof json?.platformFeeWithheld === 'number' ? json.platformFeeWithheld : undefined,
        refundFailed: json?.refundFailed === true,
        refundNeedsCheck: json?.refundNeedsCheck === true,
        // Cancelling a part-paid COD order costs the buyer their deposit. Say so
        // — they must never discover it from a bank statement.
        depositForfeited: typeof json?.depositForfeited === 'number' && json.depositForfeited > 0
          ? json.depositForfeited
          : undefined,
      })
      await refresh()
    } else {
      alert(json?.error ?? L('Could not cancel. Please try again.', 'రద్దు చేయలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
    }
    setCancelBusy(false)
  }, [cancellingOrder, refresh, L])

  // Active orders only — resolved ones (delivered / picked up / received, or an
  // acknowledged decline / cancel) live on the separate history page. A declined
  // or cancelled order that's NOT yet acknowledged stays here so the buyer sees it.
  const activeOrders = orders.filter((o) => !isResolved(o))
  const completedCount = orders.length - activeOrders.length
  // Text search narrows the list on screen only; counts above stay whole.
  const { query, setQuery, matches, vocabulary, searching } = useOrderSearch(activeOrders, consumerOrderIndex)
  const shownOrders = activeOrders.filter(matches)

  return (
    <main className="min-h-screen bg-gg-surface pb-28">
      <OrdersHeader title={tx.myOrders} fallback="/consumer" />

      <div className="px-4 pt-4 space-y-4 max-w-lg mx-auto">
        {state.status === 'authenticated' && !error && (
          <OrdersTabs on="active" active={activeOrders.length} history={completedCount} />
        )}

        {state.status === 'authenticated' && !error && !loading && activeOrders.length > 0 && (
          <OrderSearchBox shop value={query} onChange={setQuery} matchCount={shownOrders.length} vocabulary={vocabulary} />
        )}

        {state.status === 'loading' || loading ? (
          <OrderLoading />
        ) : state.status === 'anonymous' ? (
          <OrderNotice icon={<LockIcon size={26} />} title={L('Log in to see your orders', 'మీ ఆర్డర్‌లు చూడటానికి లాగిన్ అవ్వండి')}>
            <button type="button" onClick={openAuth} className={ORDER_PRIMARY}>{L('Log in', 'లాగిన్')}</button>
          </OrderNotice>
        ) : error ? (
          <div className="space-y-3">
            <CartAlert>{error}</CartAlert>
            <button type="button" onClick={() => void refresh()} className={ORDER_PLAIN}>{L('Try again', 'మళ్లీ ప్రయత్నించండి')}</button>
          </div>
        ) : orders.length === 0 ? (
          <OrderNotice icon={<BasketIcon />} title={L('No orders yet', 'ఇంకా ఆర్డర్లు లేవు')}>
            <Link href="/consumer" className={ORDER_PRIMARY}>{L('Browse harvests', 'కోతలు చూడండి')}</Link>
          </OrderNotice>
        ) : (
          <div className="space-y-3">
            {activeOrders.length === 0 ? (
              <OrderNotice icon={<BasketIcon />} title={L('No active orders', 'ప్రస్తుత ఆర్డర్‌లు లేవు')}>
                <Link href="/consumer" className={ORDER_PRIMARY}>{L('Browse harvests', 'కోతలు చూడండి')}</Link>
              </OrderNotice>
            ) : searching && shownOrders.length === 0 ? (
              <OrderNotice title={L('No orders match your search', 'మీ వెతుకుటకు సరిపోయే ఆర్డర్లు లేవు')}>
                <button type="button" onClick={() => setQuery('')} className={ORDER_PLAIN}>{L('Clear search', 'వెతుకుట తీసివేయండి')}</button>
              </OrderNotice>
            ) : (
              shownOrders.map((order) => (
                <OrderCard
                  key={order.id}
                  order={order}
                  onComplaint={setComplaintFor}
                  onFeedback={setFeedbackFor}
                  onAcknowledge={acknowledge}
                  onConfirmReceipt={confirmReceipt}
                  onCancel={setCancellingOrder}
                  onPaid={() => void refresh(true)}
                  busy={busyId === order.id}
                />
              ))
            )}
          </div>
        )}

        <div className="pt-2 flex flex-col items-center">
          <Link href="/consumer/complaints" className="min-h-[44px] flex items-center text-[14px] font-semibold text-gg-primary underline underline-offset-4 decoration-gg-line">
            {L('My complaints', 'నా ఫిర్యాదులు')}
          </Link>
          <Link href="/buyer-protection" className="min-h-[44px] flex items-center text-center text-[14px] font-semibold text-gg-primary underline underline-offset-4 decoration-gg-line">
            {L('Buyer protection & refund policy', 'కొనుగోలుదారు రక్షణ & రీఫండ్ విధానం')}
          </Link>
        </div>
      </div>

      {complaintFor !== null && (
        <ComplaintModal
          presetOrderCode={complaintFor || null}
          onClose={() => setComplaintFor(null)}
          onCreated={() => setComplaintFor(null)}
        />
      )}

      {feedbackFor && (
        <OrderFeedbackModal
          orderId={feedbackFor.id}
          produceName={feedbackFor.produce_name}
          completed={isCompleted(feedbackFor)}
          existing={feedbackFor.my_review ?? null}
          onClose={() => setFeedbackFor(null)}
          onSaved={() => { setFeedbackFor(null); void refresh() }}
        />
      )}

      {cancellingOrder && (
        <CancelOrderModal
          order={cancellingOrder}
          cancelling={cancelBusy}
          onClose={() => setCancellingOrder(null)}
          onConfirm={cancelOrder}
        />
      )}

      {cancelledInfo && (
        <CancelSuccessSheet
          wasPaid={cancelledInfo.wasPaid}
          refundAmount={cancelledInfo.refundAmount}
          platformFeeWithheld={cancelledInfo.platformFeeWithheld}
          refundFailed={cancelledInfo.refundFailed}
          refundNeedsCheck={cancelledInfo.refundNeedsCheck}
          depositForfeited={cancelledInfo.depositForfeited}
          onClose={() => setCancelledInfo(null)}
        />
      )}
    </main>
  )
}
