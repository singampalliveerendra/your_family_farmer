'use client'

import { useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { useReviewTerms } from '@/components/TermsParts'
import { CART_INPUT, CartAlert } from '@/components/consumer/CartParts'
import { ORDER_PLAIN, OrderCardBox, OrderStars } from '@/components/consumer/OrderParts'

export type MyReview = {
  id: string
  star_rating: number
  review_text: string | null
  created_at: string
}

// Shown on the order detail page in every order status. Lets the buyer rate
// the produce they ordered (one review per order), or shows the review they
// already left. On a completed order it's a public verified-buyer rating; on
// any other order it's private feedback (see src/lib/orderFeedback).
export default function ProduceReviewBox({
  orderId,
  produceName,
  completed = true,
  existing,
}: {
  orderId: string
  produceName: string
  completed?: boolean
  existing: MyReview | null
}) {
  const { L } = useLang()
  const [review, setReview] = useState<MyReview | null>(existing)
  const [rating, setRating] = useState(0)
  const [text, setText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const terms = useReviewTerms()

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
        ? L('You already reviewed this order.', 'మీరు ఇప్పటికే ఈ ఆర్డర్‌ను సమీక్షించారు.')
        : (json?.error ?? L('Could not submit. Try again.', 'సమర్పించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.')))
      return
    }
    terms.accepted()
    setReview(json.review)
  }

  if (review) {
    return (
      <OrderCardBox title={L('Your rating', 'మీ రేటింగ్')}>
        <OrderStars value={review.star_rating} />
        {review.review_text && <p className="text-[14px] text-gg-primary mt-2 leading-relaxed break-words">{review.review_text}</p>}
        <p className="text-[13px] text-gg-success mt-2">
          {completed
            ? L('Thanks for helping other buyers!', 'ఇతర కొనుగోలుదారులకు సహాయం చేసినందుకు ధన్యవాదాలు!')
            : L('Thanks for your feedback!', 'మీ అభిప్రాయానికి ధన్యవాదాలు!')}
        </p>
      </OrderCardBox>
    )
  }

  return (
    <OrderCardBox title={completed ? L(`Rate ${produceName}`, `${produceName} కు రేటింగ్ ఇవ్వండి`) : L('Rate this order', 'ఈ ఆర్డర్‌కు రేటింగ్ ఇవ్వండి')}>
      <p className="text-[13px] text-gg-muted -mt-2 mb-2 leading-snug">
        {completed
          ? L('How was it? Your review helps other buyers.', 'ఎలా ఉంది? మీ సమీక్ష ఇతర కొనుగోలుదారులకు సహాయపడుతుంది.')
          : L('Tell us about this order. This stays private and helps us improve.', 'ఈ ఆర్డర్ గురించి చెప్పండి. ఇది గోప్యంగా ఉంటుంది & మేము మెరుగుపడటానికి సహాయపడుతుంది.')}
      </p>
      <OrderStars value={rating} onPick={setRating} />
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 600))}
        placeholder={L('Share a few words (optional)', 'కొన్ని మాటలు రాయండి (ఐచ్ఛికం)')}
        aria-label={L('Share a few words (optional)', 'కొన్ని మాటలు రాయండి (ఐచ్ఛికం)')}
        rows={2}
        className={`${CART_INPUT} text-[16px] resize-none my-3`}
      />
      {terms.tick && <div className="mb-3">{terms.tick}</div>}
      {error && <div className="mb-3"><CartAlert>{error}</CartAlert></div>}
      <button type="button" onClick={submit} disabled={submitting} className={ORDER_PLAIN}>
        {submitting ? L('Submitting…', 'సమర్పిస్తోంది…') : L('Submit rating', 'రేటింగ్ సమర్పించు')}
      </button>
    </OrderCardBox>
  )
}
