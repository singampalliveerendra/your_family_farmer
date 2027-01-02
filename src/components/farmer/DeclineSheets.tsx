'use client'

import { useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { isOrderPaid, isPaymentClaimed } from '@/lib/payment'
import { formatQty } from '@/lib/saleStep'
import { TickIcon } from '@/components/consumer/CartParts'
import { ORDER_PLAIN, ORDER_PRIMARY, OrderSheet } from '@/components/consumer/OrderParts'
import type { FarmerOrder } from './OrderCard'
import { SELLER_INPUT, SELLER_LABEL, SELLER_NOTE } from './SellerParts'
import { OrderBox } from './SellerOrderParts'

/* ─── Decline success / refund confirmation sheet ──────────── */
export function DeclineSuccessSheet({
  result,
  onClose,
}: {
  // needsCheck: the buyer only said "I paid" — the farmer checks their UPI
  // before refunding, so it is not a refund already started.
  result: { buyerName: string | null; amount: number | null; refundInitiated: boolean; needsCheck?: boolean }
  onClose: () => void
}) {
  const { L } = useLang()
  const buyer = result.buyerName || L('the customer', 'కస్టమర్')
  const some = result.amount != null && result.amount > 0
  return (
    <OrderSheet title={L('Order declined', 'ఆర్డర్ తిరస్కరించబడింది')} onClose={onClose}>
      <span aria-hidden className="order-success-icon mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gg-sage text-gg-primary"><TickIcon /></span>
      {result.needsCheck ? (
        <OrderBox tone="warn" title={L('Check your UPI first', 'ముందు మీ UPI చూడండి')}>
          {L(
            `${buyer} said they paid${some ? ` ₹${result.amount}` : ''}. Check that the money reached your UPI. Only if it did, send it back to them.`,
            `${buyer} చెల్లించామని చెప్పారు${some ? ` (₹${result.amount})` : ''}. ఆ డబ్బు మీ UPIకి వచ్చిందో చూడండి. వచ్చి ఉంటేనే తిరిగి పంపండి.`,
          )}
        </OrderBox>
      ) : result.refundInitiated ? (
        <OrderBox tone="ok" title={L('Refund initiated', 'రీఫండ్ ప్రారంభమైంది')}>
          <p>
            {some
              ? L(`A refund of ₹${result.amount} has been started to ${buyer}.`, `${buyer}కు ₹${result.amount} రీఫండ్ ప్రారంభమైంది.`)
              : L(`A refund has been started to ${buyer}.`, `${buyer}కు రీఫండ్ ప్రారంభమైంది.`)}
          </p>
          <p className="mt-1 text-[13px]">
            {L('It will reach their account in 3–5 business days. The customer has been told this automatically.', 'కొనుగోలుదారు ఖాతాకు 3–5 పని దినాలలో జమ అవుతుంది. కస్టమర్‌కు ఇది తెలియజేయబడింది.')}
          </p>
        </OrderBox>
      ) : (
        <OrderBox>{L(`${buyer} hadn't paid yet, so no refund is needed.`, `${buyer} ఇంకా చెల్లించలేదు, కాబట్టి రీఫండ్ అవసరం లేదు.`)}</OrderBox>
      )}
      <button type="button" onClick={onClose} className={ORDER_PRIMARY}>{L('Done', 'సరే')}</button>
    </OrderSheet>
  )
}

/* ─── Decline reason bottom sheet ──────────────────────────── */
// The English words are what is saved and what the buyer is shown; the Telugu is
// only the farmer's label for the button.
const DECLINE_PRESETS = [
  { save: 'Stock finished', te: 'స్టాక్ అయిపోయింది' },
  { save: 'Not available this week', te: 'ఈ వారం అందుబాటులో లేదు' },
  { save: 'Price changed', te: 'ధర మారింది' },
  { save: 'Incorrect order details', te: 'ఆర్డర్ వివరాలు తప్పు' },
]

export function DeclineReasonSheet({
  order,
  processing,
  onCancel,
  onConfirm,
}: {
  order: FarmerOrder
  processing: boolean
  onCancel: () => void
  onConfirm: (reason: string) => void
}) {
  const { L } = useLang()
  const [selected, setSelected] = useState<string | null>(null)
  const [custom, setCustom] = useState('')

  const finalReason = selected ?? custom.trim()
  const canSubmit = finalReason.length >= 3 && !processing

  // Refund preview, shown BEFORE the farmer confirms. A farmer decline makes the
  // buyer whole — it refunds the FULL amount they paid: produce price plus the
  // delivery and platform fees stamped on this row. Mirrors the decline API.
  // Only relevant once the buyer's money is in or claimed.
  const buyerPaid = isOrderPaid(order.payment_status) || isPaymentClaimed(order.payment_status)
  const buyerRefund =
    (Number(order.total_price) || 0) +
    (Number(order.delivery_fee) || 0) +
    (Number(order.platform_fee) || 0)
  // Declining carries a penalty for the farmer equal to the platform fee on this
  // order — it recovers the fee the platform refunds to the buyer in full, and
  // is deducted from the farmer's payout (shown negative in their report).
  const farmerPenalty = Math.max(0, Number(order.platform_fee) || 0)

  return (
    <OrderSheet title={L('Why decline this order?', 'ఎందుకు తిరస్కరిస్తున్నారు?')} onClose={onCancel} locked={processing}>
      <p className={`${SELLER_NOTE} !mt-0`}>
        <span className="font-semibold text-gg-primary">{order.buyer_name || L('Buyer', 'కొనుగోలుదారు')}</span>
        {order.produce_name && <> · {order.produce_name}</>}
        {order.quantity != null && <> · {formatQty(order.quantity)} {order.unit || 'kg'}</>}
      </p>

      {/* "Are you sure?" warning — declining can't be undone. */}
      <OrderBox tone="warn">
        {L('Are you sure you want to decline this order? This cannot be undone.', 'మీరు ఖచ్చితంగా ఈ ఆర్డర్‌ను తిరస్కరించాలనుకుంటున్నారా? దీన్ని తిరిగి మార్చలేరు.')}
      </OrderBox>

      {/* Refund preview — what the buyer gets back if the farmer declines. */}
      {buyerPaid && buyerRefund > 0 && (
        <OrderBox title={<Money label={L('Buyer will be refunded', 'కొనుగోలుదారుకు తిరిగి ఇవ్వబడేది')} value={`₹${Math.round(buyerRefund)}`} />}>
          {L('The full amount they paid (including any delivery & platform fees) is refunded in 3–5 business days.', 'వారు చెల్లించిన పూర్తి మొత్తం (డెలివరీ, ప్లాట్‌ఫామ్ ఫీజులతో సహా) 3–5 పని దినాలలో తిరిగి ఇవ్వబడుతుంది.')}
        </OrderBox>
      )}

      {/* Penalty warning — the farmer bears the platform fee on a decline. */}
      {farmerPenalty > 0 && (
        <OrderBox tone="bad" title={<Money label={L('Your penalty', 'మీ జరిమానా')} value={`− ₹${Math.round(farmerPenalty)}`} />}>
          {L(`Declining this order costs you a platform-fee penalty of ₹${Math.round(farmerPenalty)}, deducted from your payout.`, `ఈ ఆర్డర్‌ను తిరస్కరిస్తే ₹${Math.round(farmerPenalty)} ప్లాట్‌ఫామ్ ఫీజు జరిమానా మీ చెల్లింపు నుండి తీసివేయబడుతుంది.`)}
        </OrderBox>
      )}

      <div>
        <p className={SELLER_LABEL}>{L('Pick a reason', 'కారణం ఎంచుకోండి')}</p>
        <p className={`${SELLER_NOTE} -mt-0.5 mb-2`}>{L('The reason will be shown to the buyer', 'కారణం కొనుగోలుదారుకు చూపబడుతుంది')}</p>
        <div className="grid grid-cols-2 gap-2">
          {DECLINE_PRESETS.map(({ save, te }) => (
            <button
              key={save}
              type="button"
              aria-pressed={selected === save}
              onClick={() => { setSelected(save); setCustom('') }}
              className={`min-h-[48px] rounded-xl border px-3 py-2 text-left text-[14px] leading-snug text-gg-primary ${
                selected === save ? 'border-gg-primary bg-gg-sage font-semibold' : 'border-gg-line bg-white font-medium active:bg-gg-surface-low'
              }`}
            >
              {L(save, te)}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label htmlFor="decline-reason" className={SELLER_LABEL}>{L('Or type your reason', 'లేదా టైప్ చేయండి')}</label>
        <textarea
          id="decline-reason"
          value={custom}
          onChange={(e) => { setCustom(e.target.value); if (e.target.value.trim()) setSelected(null) }}
          placeholder={L('e.g. Heavy rain damaged the harvest', 'ఉదా. భారీ వర్షం వల్ల పంట పాడైంది')}
          rows={2}
          className={`${SELLER_INPUT} resize-none`}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onCancel} disabled={processing} className={ORDER_PLAIN}>{L('Cancel', 'రద్దు')}</button>
        <button
          type="button"
          onClick={() => onConfirm(finalReason)}
          disabled={!canSubmit}
          className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-red-700 px-3 text-center text-[15px] font-bold leading-tight text-white active:bg-red-800 disabled:opacity-50"
        >
          {processing ? L('Declining...', 'తిరస్కరిస్తోంది...') : L('Confirm decline', 'తిరస్కరణ నిర్ధారించండి')}
        </button>
      </div>
    </OrderSheet>
  )
}

function Money({ label, value }: { label: string; value: string }) {
  return <span className="flex items-baseline justify-between gap-3"><span>{label}</span><span className="flex-shrink-0 text-[16px] font-bold tabular-nums">{value}</span></span>
}
