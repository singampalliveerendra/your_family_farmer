'use client'

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { useLang } from '@/lib/LanguageContext'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import ComplaintModal from '@/components/consumer/ComplaintModal'
import OrderFeedbackModal from '@/components/consumer/OrderFeedbackModal'
import OrderCard, { ConsumerOrder as Order, isResolved, isCompleted } from '@/components/consumer/OrderCard'
import OrderSearchBox from '@/components/OrderSearchBox'
import { consumerOrderIndex } from '@/lib/orderSearch'
import { useOrderSearch } from '@/lib/useOrderSearch'
import { useSearchHighlight } from '@/lib/useSearchHighlight'
import { BasketIcon, CartAlert } from '@/components/consumer/CartParts'
import { LockIcon, ORDER_PLAIN, ORDER_PRIMARY, OrderLoading, OrderNotice, OrdersHeader, OrdersTabs } from '@/components/consumer/OrderParts'

export default function ConsumerOrderHistoryPage() {
  const { L } = useLang()
  const { state, openAuth } = useConsumerAuth()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Order code the complaint modal is pinned to ('' means a general complaint
  // with no preset). null means the modal is closed.
  const [complaintFor, setComplaintFor] = useState<string | null>(null)
  // Order the feedback sheet is open for (null = closed).
  const [feedbackFor, setFeedbackFor] = useState<Order | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    const r = await fetch('/api/consumer/orders', { credentials: 'same-origin' }).catch(() => null)
    if (!r) { setError(L('Could not load orders. Check your connection.', 'ఆర్డర్లు లోడ్ కాలేదు. మీ కనెక్షన్ చూడండి.')); setLoading(false); return }
    const json = await r.json().catch(() => ({}))
    if (!r.ok) { setError(json?.error ?? L('Could not load orders.', 'ఆర్డర్లు లోడ్ కాలేదు.')); setLoading(false); return }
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

  // Resolved orders only — delivered / picked up / received / declined /
  // cancelled. Active ones stay on /consumer/orders.
  const completedOrders = orders.filter(isResolved)
  const activeCount = orders.length - completedOrders.length
  // Text search narrows the list on screen only; counts above stay whole.
  const { query, setQuery, matches, vocabulary, searching } = useOrderSearch(completedOrders, consumerOrderIndex)
  const shownOrders = completedOrders.filter(matches)
  const highlightRef = useSearchHighlight(query)

  return (
    <main className="min-h-screen bg-gg-surface pb-28">
      <OrdersHeader title={L('Order history', 'ఆర్డర్ చరిత్ర')} fallback="/consumer/orders" />

      <div className="px-4 pt-4 space-y-4 max-w-lg mx-auto">
        {state.status === 'authenticated' && !error && (
          <OrdersTabs on="history" active={activeCount} history={completedOrders.length} />
        )}

        {state.status === 'authenticated' && !error && !loading && completedOrders.length > 0 && (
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
        ) : completedOrders.length === 0 ? (
          <OrderNotice icon={<BasketIcon />} title={L('No completed orders yet', 'పూర్తయిన ఆర్డర్‌లు లేవు')}>
            <Link href="/consumer/orders" className={ORDER_PLAIN}>{L('Active orders', 'ప్రస్తుత ఆర్డర్‌లు')}</Link>
          </OrderNotice>
        ) : searching && shownOrders.length === 0 ? (
          <OrderNotice title={L('No orders match your search', 'మీ వెతుకుటకు సరిపోయే ఆర్డర్లు లేవు')}>
            <button type="button" onClick={() => setQuery('')} className={ORDER_PLAIN}>{L('Clear search', 'వెతుకుట తీసివేయండి')}</button>
          </OrderNotice>
        ) : (
          <div ref={highlightRef} className="space-y-3">
            {shownOrders.map((order) => (
              <OrderCard key={order.id} order={order} onComplaint={setComplaintFor} onFeedback={setFeedbackFor} />
            ))}
          </div>
        )}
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
    </main>
  )
}
