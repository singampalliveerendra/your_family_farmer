'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useLang } from '@/lib/LanguageContext'
import { isOrderPaid, isPaymentClaimed, isDepositPaid } from '@/lib/payment'
import type { ConsumerOrder } from '@/components/consumer/OrderCard'
import { BillRow, CART_INPUT } from '@/components/consumer/CartParts'
import { ORDER_PLAIN, ORDER_PRIMARY, OrderSheet } from '@/components/consumer/OrderParts'

// Animated "Order cancelled" confirmation, shown after a buyer cancels — mirrors
// the order-placed and farmer-decline success screens. `wasPaid` adds a refund
// note since a paid order is refunded automatically on cancel.
export function CancelSuccessSheet({
  wasPaid,
  refundAmount,
  platformFeeWithheld,
  refundFailed = false,
  refundNeedsCheck = false,
  depositForfeited,
  onClose,
}: {
  wasPaid: boolean
  refundAmount?: number
  platformFeeWithheld?: number
  // The automatic gateway refund couldn't be processed — the order is still
  // cancelled, but the refund will be settled manually.
  refundFailed?: boolean
  // The buyer only said "I paid" (UPI to the farmer); the refund waits until
  // the payment is checked, so it must not be called "started".
  refundNeedsCheck?: boolean
  // Part-paid COD: the deposit the buyer just lost by cancelling. Shown plainly
  // — they must not find out from a bank statement.
  depositForfeited?: number
  onClose: () => void
}) {
  const { L } = useLang()
  const showFeeBreakdown = wasPaid && (platformFeeWithheld ?? 0) > 0
  const forfeited = depositForfeited ?? 0
  return (
    <div className="fixed inset-0 z-[130] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-gg-surface w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-6 max-h-[92dvh] overflow-y-auto text-center space-y-3">
        <div className="relative w-16 h-16 mx-auto">
          <span className="order-success-ring bg-gg-line" aria-hidden />
          <div className="order-success-icon relative w-16 h-16 rounded-full bg-gg-sage flex items-center justify-center text-3xl font-black text-gg-primary">
            ✓
          </div>
        </div>
        <div className="order-success-rise space-y-2">
          <h2 className="gg-serif font-semibold text-gg-primary text-[22px] leading-tight">
            {L('Order cancelled', 'ఆర్డర్ రద్దు చేయబడింది')}
          </h2>
          {wasPaid ? (
            <>
              <p className="text-[14px] text-gg-muted leading-snug">
                {refundNeedsCheck
                  ? L('Your order is cancelled. The farmer will check that your UPI payment reached them, then your money is sent back.', 'మీ ఆర్డర్ రద్దు చేయబడింది. మీ UPI చెల్లింపు అందిందో లేదో రైతు చూసి, తర్వాత మీ డబ్బు తిరిగి పంపిస్తారు.')
                  : refundFailed
                  ? L('Your order is cancelled. The automatic refund could not be processed right now — our team will refund you manually within a few days.', 'మీ ఆర్డర్ రద్దు చేయబడింది. ఆటోమేటిక్ రీఫండ్ ఇప్పుడు జరగలేదు — మా బృందం కొన్ని రోజుల్లో మాన్యువల్‌గా రీఫండ్ చేస్తుంది.')
                  : L('A refund has been started — it will reach your account in 3–5 business days.', 'రీఫండ్ ప్రారంభమైంది — 3–5 పని దినాలలో మీ ఖాతాకు జమ అవుతుంది.')}
              </p>
              {showFeeBreakdown && (
                <div className="bg-white border border-gg-line rounded-2xl px-4 py-3 text-left space-y-1">
                  {refundAmount != null && (
                    <div className="flex items-center justify-between text-[14px]">
                      <span className="text-gg-muted">{L('Refund amount', 'రీఫండ్ మొత్తం')}</span>
                      <span className="font-bold text-gg-primary">₹{refundAmount}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[14px]">
                    <span className="text-gg-muted">{L('Platform fee (not refunded)', 'ప్లాట్‌ఫామ్ ఫీజు (తిరిగి ఇవ్వబడదు)')}</span>
                    <span className="font-bold text-red-700">₹{platformFeeWithheld}</span>
                  </div>
                  <p className="text-[13px] text-gg-muted leading-snug pt-1">
                    {L('Since the order was cancelled by you, the platform fee covers the payment & service cost and is not refunded.', 'ఆర్డర్‌ను మీరు రద్దు చేసినందున, ప్లాట్‌ఫామ్ ఫీజు చెల్లింపు, సేవా ఖర్చును కవర్ చేస్తుంది, తిరిగి ఇవ్వబడదు.')}
                  </p>
                </div>
              )}
            </>
          ) : forfeited > 0 ? (
            <>
              <p className="text-[14px] text-gg-muted leading-snug">
                {L('Your order has been cancelled. The farmer has been notified.', 'మీ ఆర్డర్ రద్దు చేయబడింది. రైతుకు తెలియజేయబడింది.')}
              </p>
              <div className="bg-white border border-gg-line rounded-2xl px-4 py-3 text-left space-y-1">
                <div className="flex items-center justify-between text-[14px]">
                  <span className="text-gg-muted">{L('Deposit (not refunded)', 'డిపాజిట్ (తిరిగి ఇవ్వబడదు)')}</span>
                  <span className="font-extrabold text-red-700">₹{forfeited}</span>
                </div>
                <p className="text-[13px] text-gg-muted leading-snug pt-1">
                  {L('You cancelled after the farmer had already set this harvest aside for you, so the deposit is not refunded. Nothing more is owed.', 'రైతు ఈ కోతను మీ కోసం పక్కన పెట్టిన తర్వాత మీరు రద్దు చేశారు, కాబట్టి డిపాజిట్ తిరిగి ఇవ్వబడదు. ఇక ఏమీ చెల్లించనవసరం లేదు.')}
                </p>
              </div>
            </>
          ) : (
            <p className="text-[14px] text-gg-muted leading-snug">
              {L('Your order has been cancelled. The farmer has been notified.', 'మీ ఆర్డర్ రద్దు చేయబడింది. రైతుకు తెలియజేయబడింది.')}
            </p>
          )}
        </div>
        <Link
          href="/consumer/orders/history"
          className="min-h-[44px] flex items-center justify-center text-[14px] font-semibold text-gg-primary underline underline-offset-4"
        >
          {L('View order history', 'ఆర్డర్ చరిత్ర చూడండి')}
        </Link>
        <button
          onClick={onClose}
          className={ORDER_PRIMARY}
        >
          {L('Done', 'సరే')}
        </button>
      </div>
    </div>
  )
}

// Lets the buyer pick / type a reason before cancelling. The reason is stored on
// the order and shown to the farmer, so they understand why it fell through.
export default function CancelOrderModal({
  order,
  cancelling,
  onClose,
  onConfirm,
}: {
  order: ConsumerOrder
  cancelling: boolean
  onClose: () => void
  onConfirm: (reason: string) => void
}) {
  const { L } = useLang()

  // Refund preview, shown BEFORE the buyer confirms. A buyer cancel refunds the
  // produce price only (= total_price) and WITHHOLDS the platform fee — it
  // covers the payment/service cost already incurred. Mirrors the cancel API and
  // the post-cancel success sheet. Only relevant once money is in or claimed.
  const wasPaid = isOrderPaid(order.payment_status) || isPaymentClaimed(order.payment_status)
  const refundAmount = Math.max(0, Number(order.total_price) || 0)
  const platformFeeWithheld = Math.max(0, Number(order.platform_fee) || 0)

  // Part-paid COD: cancelling costs the buyer their deposit outright. Warn them
  // here, while they can still back out — not on the screen afterwards.
  const depositAtRisk = isDepositPaid(order.payment_status)
    ? Math.max(0, Number(order.cod_deposit) || 0)
    : 0

  const presets = [
    L('Ordered by mistake', 'పొరపాటున ఆర్డర్ చేశాను'),
    L('Found it cheaper elsewhere', 'వేరే చోట చౌకగా దొరికింది'),
    L('No longer needed', 'ఇప్పుడు అవసరం లేదు'),
    L('Delivery / pickup takes too long', 'డెలివరీ / పికప్ చాలా ఆలస్యం'),
  ]
  const [reason, setReason] = useState('')

  return (
    <OrderSheet title={L('Cancel order?', 'ఆర్డర్ రద్దు చేయాలా?')} onClose={onClose} locked={cancelling}>
      {depositAtRisk > 0 && (
        <div className="bg-red-50 text-red-900 rounded-2xl px-4 py-3">
          <p className="text-[15px] font-semibold">
            {L(`You will lose your ₹${depositAtRisk} deposit`, `మీరు మీ ₹${depositAtRisk} డిపాజిట్ కోల్పోతారు`)}
          </p>
          <p className="text-[13px] leading-snug mt-0.5">
            {L('The farmer has set this harvest aside for you. If you cancel now, the deposit is not refunded.', 'రైతు ఈ కోతను మీ కోసం పక్కన పెట్టారు. ఇప్పుడు రద్దు చేస్తే డిపాజిట్ తిరిగి ఇవ్వబడదు.')}
          </p>
        </div>
      )}

      {/* Cancelling can't be undone. */}
      <p className="bg-gg-warn-bg text-gg-on-warn-bg rounded-2xl px-4 py-3 text-[14px] font-semibold leading-snug">
        {L('Are you sure you want to cancel this order? This cannot be undone.', 'మీరు ఖచ్చితంగా ఈ ఆర్డర్‌ను రద్దు చేయాలనుకుంటున్నారా? దీన్ని తిరిగి మార్చలేరు.')}
      </p>

      {/* Refund preview — what the buyer will get back if they go ahead. */}
      {wasPaid && (
        <div className="bg-white border border-gg-line rounded-2xl px-4 py-3 space-y-2">
          <BillRow label={L('You will be refunded', 'మీకు తిరిగి వచ్చేది')} value={<b className="text-[17px]">₹{refundAmount}</b>} />
          {platformFeeWithheld > 0 && (
            <BillRow
              label={L('Platform fee (not refunded)', 'ప్లాట్‌ఫామ్ ఫీజు (తిరిగి ఇవ్వబడదు)')}
              note={L('Since you are cancelling, the platform fee covers the payment & service cost and is not refunded.', 'మీరు రద్దు చేస్తున్నందున, ప్లాట్‌ఫామ్ ఫీజు చెల్లింపు, సేవా ఖర్చును కవర్ చేస్తుంది, తిరిగి ఇవ్వబడదు.')}
              value={`₹${platformFeeWithheld}`}
            />
          )}
          <p className="text-[13px] text-gg-muted leading-snug">
            {isPaymentClaimed(order.payment_status)
              ? L('The farmer first checks that your UPI payment reached them, then the refund is sent.', 'మీ UPI చెల్లింపు అందిందో లేదో రైతు ముందు చూసి, తర్వాత రీఫండ్ పంపిస్తారు.')
              : L('The refund reaches your account in 3–5 business days.', 'రీఫండ్ 3–5 పని దినాలలో మీ ఖాతాకు జమ అవుతుంది.')}
          </p>
        </div>
      )}

      <div>
        <p className="text-[14px] text-gg-primary font-semibold mb-2">{L('Please tell the farmer why', 'రైతుకు కారణం చెప్పండి')}</p>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={reason === p}
              onClick={() => setReason(p)}
              className={`text-[13px] font-medium min-h-[40px] px-3.5 rounded-full border ${
                reason === p ? 'bg-gg-primary text-white border-gg-primary' : 'bg-white text-gg-primary border-gg-line active:bg-gg-sage'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          maxLength={300}
          placeholder={L('Reason (optional)', 'కారణం (ఐచ్ఛికం)')}
          aria-label={L('Reason (optional)', 'కారణం (ఐచ్ఛికం)')}
          className={`${CART_INPUT} bg-white text-[16px] resize-none mt-3`}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onClose} disabled={cancelling} className={ORDER_PLAIN}>{L('Keep order', 'ఆర్డర్ ఉంచు')}</button>
        <button
          type="button"
          onClick={() => onConfirm(reason.trim())}
          disabled={cancelling}
          className="min-h-[50px] rounded-xl bg-red-700 text-white font-bold text-[15px] px-3 active:bg-red-800 disabled:opacity-60"
        >
          {cancelling ? L('Cancelling...', 'రద్దు...') : L('Cancel order', 'రద్దు చేయి')}
        </button>
      </div>
    </OrderSheet>
  )
}
