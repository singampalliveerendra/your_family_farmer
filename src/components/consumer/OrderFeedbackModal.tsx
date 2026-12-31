'use client'

import { useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { useReviewTerms } from '@/components/TermsParts'
import { localizeName } from '@/lib/localizeName'
import { CART_INPUT, CartAlert } from '@/components/consumer/CartParts'
import { ORDER_PRIMARY, OrderSheet, OrderStars } from '@/components/consumer/OrderParts'
import type { MyReview } from '@/components/consumer/ProduceReviewBox'

// Shared feedback sheet, opened from an order card. A buyer can rate the produce
// for any of their orders. For a completed order it's a public verified-buyer
// rating; for a declined / cancelled / pending order it's private feedback about
// the order experience (kept off the public produce card).
export default function OrderFeedbackModal({
  orderId,
  produceName,
  completed,
  existing,
  onClose,
  onSaved,
}: {
  orderId: string
  produceName: string | null
  completed: boolean
  existing: MyReview | null
  onClose: () => void
  onSaved: () => void
}) {
  const { L, lang } = useLang()
  const name = localizeName(produceName, lang) || L('this harvest', 'ఈ కోత')
  const [rating, setRating] = useState(existing?.star_rating ?? 0)
  const [text, setText] = useState(existing?.review_text ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const terms = useReviewTerms()
  const readOnly = Boolean(existing)

  const submit = async () => {
    if (rating === 0) { setError(L('Please tap a star to rate.', 'రేటింగ్ కోసం స్టార్ నొక్కండి.')); return }
    if (terms.missing) { setError(terms.missing); return }
    setSubmitting(true)
    setError('')
    const res = await fetch('/api/produce-reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ order_id: orderId, star_rating: rating, review_text: text.trim() || null, accept_terms: terms.accepting }),
    }).catch(() => null)
    const json = await res?.json().catch(() => ({})) as { review?: MyReview; error?: string; code?: string }
    setSubmitting(false)
    if (!res || !res.ok || !json.review) {
      if (terms.refused(json?.code)) { setError(L('Please tick the box to agree to the terms.', 'నిబంధనలకు అంగీకరిస్తూ బాక్స్‌లో టిక్ చేయండి.')); return }
      setError(json?.error === 'already_reviewed'
        ? L('You already gave feedback on this order.', 'మీరు ఇప్పటికే ఈ ఆర్డర్‌పై అభిప్రాయం ఇచ్చారు.')
        : (json?.error ?? L('Could not submit. Try again.', 'సమర్పించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.')))
      return
    }
    terms.accepted()
    onSaved()
  }

  return (
    <OrderSheet
      title={readOnly ? L('Your feedback', 'మీ అభిప్రాయం') : completed ? L(`Rate ${name}`, `${name} కు రేటింగ్ ఇవ్వండి`) : L('Give feedback', 'అభిప్రాయం ఇవ్వండి')}
      onClose={onClose}
      locked={submitting}
    >
      <p className="text-[14px] text-gg-muted leading-snug">
        {readOnly
          ? L('Thanks for helping other buyers!', 'ఇతర కొనుగోలుదారులకు సహాయం చేసినందుకు ధన్యవాదాలు!')
          : completed
            ? L('How was it? Your review helps other buyers.', 'ఎలా ఉంది? మీ సమీక్ష ఇతర కొనుగోలుదారులకు సహాయపడుతుంది.')
            : L('Tell us about this order. This stays private and helps us improve.', 'ఈ ఆర్డర్ గురించి చెప్పండి. ఇది గోప్యంగా ఉంటుంది & మేము మెరుగుపడటానికి సహాయపడుతుంది.')}
      </p>

      <OrderStars value={rating} onPick={readOnly ? undefined : setRating} />

      {readOnly ? (
        existing?.review_text && (
          <p className="text-[14px] text-gg-primary bg-gg-sage rounded-xl px-4 py-3 leading-relaxed break-words">{existing.review_text}</p>
        )
      ) : (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 600))}
          placeholder={L('Share a few words (optional)', 'కొన్ని మాటలు రాయండి (ఐచ్ఛికం)')}
          aria-label={L('Share a few words (optional)', 'కొన్ని మాటలు రాయండి (ఐచ్ఛికం)')}
          rows={3}
          className={`${CART_INPUT} bg-white text-[16px] resize-none`}
        />
      )}

      {!readOnly && terms.tick}
      {error && <CartAlert>{error}</CartAlert>}

      {!readOnly && (
        <button type="button" onClick={submit} disabled={submitting} className={ORDER_PRIMARY}>
          {submitting ? L('Submitting…', 'సమర్పిస్తోంది…') : L('Submit feedback', 'అభిప్రాయం సమర్పించు')}
        </button>
      )}
    </OrderSheet>
  )
}
