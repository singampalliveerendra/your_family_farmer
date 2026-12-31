'use client'

import { useState, useEffect } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { CART_CARD, CART_INPUT, CART_LABEL, CartAlert } from '@/components/consumer/CartParts'
import { ORDER_PLAIN, ORDER_PRIMARY, OrderCardBox, OrderStars } from '@/components/consumer/OrderParts'
import ReportLink from '@/components/ReportLink'
import { useReviewTerms } from '@/components/TermsParts'
import { EmptyNote, FarmerFace } from '@/components/farmer/ProfileParts'

type Review = {
  id: string
  reviewer_name: string
  reviewer_location?: string
  star_rating: number
  review_text?: string
  produce_ordered?: string
  created_at: string
  /** From an order (produce_reviews), not written here (reviews). */
  from_order?: boolean
}

export default function ReviewsTab({
  reviews: initialReviews,
  farmerId,
}: {
  reviews: Record<string, unknown>[]
  farmerId: string
}) {
  const { tx, L } = useLang()
  const [reviews, setReviews] = useState<Review[]>(initialReviews as Review[])
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [rating, setRating] = useState(0)
  const [reviewText, setReviewText] = useState('')
  const [produceBought, setProduceBought] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const terms = useReviewTerms()

  // Restore already-reviewed state from localStorage on mount
  useEffect(() => {
    if (localStorage.getItem(`yff_reviewed_${farmerId}`)) setDone(true)
  }, [farmerId])

  const avg =
    reviews.length > 0
      ? reviews.reduce((sum, r) => sum + r.star_rating, 0) / reviews.length
      : 0

  const counts = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: reviews.filter((r) => r.star_rating === star).length,
  }))

  const resetForm = () => {
    setName('')
    setPhone('')
    setRating(0)
    setReviewText('')
    setProduceBought('')
    setError('')
  }

  const handleSubmit = async () => {
    if (!name.trim() || phone.replace(/\D/g, '').length < 10 || rating === 0) {
      setError(tx.reviewRequiredFields)
      return
    }
    if (terms.missing) { setError(terms.missing); return }
    setSubmitting(true)
    setError('')

    const res = await fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        farmer_id: farmerId,
        reviewer_name: name.trim(),
        reviewer_phone: phone.replace(/\D/g, '').slice(-10),
        star_rating: rating,
        review_text: reviewText.trim() || null,
        produce_ordered: produceBought.trim() || null,
        accept_terms: true,
      }),
    })

    const json = await res.json().catch(() => ({}))
    setSubmitting(false)

    if (res.status === 409 || json.error === 'already_reviewed') {
      localStorage.setItem(`yff_reviewed_${farmerId}`, '1')
      setDone(true)
      setShowForm(false)
      resetForm()
      return
    }

    if (!res.ok) {
      setError(json.error ?? tx.reviewError)
      return
    }

    terms.accepted()
    if (json.review) setReviews((prev) => [json.review as Review, ...prev])
    localStorage.setItem(`yff_reviewed_${farmerId}`, '1')
    setDone(true)
    setShowForm(false)
    resetForm()
  }

  return (
    <div className="space-y-4">
      {reviews.length > 0 && (
        <section className={`${CART_CARD} p-4 flex items-center gap-5`}>
          <div className="text-center flex-shrink-0">
            <p className="gg-serif text-[38px] font-bold text-gg-primary leading-none">{avg.toFixed(1)}</p>
            <Stars value={Math.round(avg)} />
            <p className="text-[13px] text-gg-muted mt-1">{reviews.length} {tx.reviews}</p>
          </div>
          <div className="flex-1 min-w-0 space-y-1.5">
            {counts.map(({ star, count }) => (
              <div key={star} className="flex items-center gap-2 text-[12px] text-gg-muted tabular-nums">
                <span className="w-3">{star}</span>
                <span className="flex-1 h-2 rounded-full bg-gg-surface-mid overflow-hidden">
                  <span className="block h-full rounded-full bg-[#f5b301]" style={{ width: `${(count / reviews.length) * 100}%` }} />
                </span>
                <span className="w-5 text-right">{count}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {done ? (
        <p role="status" className="rounded-2xl bg-gg-success-bg text-gg-on-success-bg px-4 py-4 text-center text-[14px] font-semibold">{tx.reviewSubmitted}</p>
      ) : !showForm ? (
        <button type="button" onClick={() => setShowForm(true)} className={reviews.length ? ORDER_PLAIN : ORDER_PRIMARY}>{tx.writeReview}</button>
      ) : (
        <OrderCardBox title={tx.writeReview}>
          <div className="space-y-4">
            <div>
              <p className={CART_LABEL}>{tx.starRatingLabel}</p>
              <OrderStars value={rating} onPick={setRating} />
            </div>
            <div>
              <label htmlFor="review-name" className={CART_LABEL}>{tx.reviewerNameLabel}</label>
              <input id="review-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={L('Ramya', 'రమ్య')} className={CART_INPUT} />
            </div>
            <div>
              <label htmlFor="review-phone" className={CART_LABEL}>{tx.reviewerPhoneLabel}</label>
              <div className="flex gap-2">
                <span className="flex items-center px-3 bg-gg-surface-mid rounded-xl text-[15px] text-gg-muted">+91</span>
                <input id="review-phone" type="tel" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9876543210" maxLength={10} className={CART_INPUT} />
              </div>
              <p className="text-[12px] text-gg-muted mt-1">{L('Used only to verify your review.', 'సమీక్షను ధృవీకరించడానికి మాత్రమే.')}</p>
            </div>
            <div>
              <label htmlFor="review-produce" className={CART_LABEL}>{tx.produceOrderedLabel}</label>
              <input id="review-produce" type="text" value={produceBought} onChange={(e) => setProduceBought(e.target.value)} placeholder={L('e.g. Tomato, Brinjal', 'ఉదా. టమాటా, వంకాయ')} className={CART_INPUT} />
            </div>
            <div>
              <label htmlFor="review-text" className={CART_LABEL}>{tx.reviewTextLabel}</label>
              <textarea id="review-text" value={reviewText} onChange={(e) => setReviewText(e.target.value.slice(0, 400))} placeholder={L('Share your experience with this farmer...', 'ఈ రైతుతో మీ అనుభవం పంచుకోండి...')} rows={3} className={`${CART_INPUT} resize-none`} />
              <p className="text-right text-[12px] text-gg-muted">{reviewText.length}/400</p>
            </div>
            {terms.tick}
            {error && <CartAlert>{error}</CartAlert>}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { setShowForm(false); resetForm() }} className={ORDER_PLAIN}>{tx.cancelBtn}</button>
              <button type="button" onClick={handleSubmit} disabled={submitting} className={ORDER_PRIMARY}>{submitting ? tx.submittingReview : tx.submitReview}</button>
            </div>
          </div>
        </OrderCardBox>
      )}

      {reviews.length === 0 && !showForm && !done && <EmptyNote>{tx.noReviews}</EmptyNote>}

      {reviews.map((review) => (
        <article key={review.id} className={`${CART_CARD} p-4`}>
          <div className="flex items-center gap-3">
            <FarmerFace name={review.reviewer_name} className="w-10 h-10 text-[15px]" />
            <div className="flex-1 min-w-0">
              <p className="text-[15px] font-semibold text-gg-primary leading-snug break-words">{review.reviewer_name}</p>
              <p className="text-[13px] text-gg-muted leading-snug">
                {[review.reviewer_location, new Date(review.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(' · ')}
              </p>
            </div>
            <Stars value={review.star_rating} />
          </div>
          {review.review_text && <p className="text-[14px] text-gg-muted mt-3 leading-relaxed whitespace-pre-line break-words">{review.review_text}</p>}
          {review.produce_ordered && <p className="text-[13px] text-gg-primary font-medium mt-2">{tx.bought} {review.produce_ordered}</p>}
          <ReportLink type={review.from_order ? 'product_review' : 'farm_review'} id={review.id} className="-mb-2 mt-1" />
        </article>
      ))}
    </div>
  )
}

function Stars({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${value} / 5`} className="block flex-shrink-0 text-[15px] leading-tight tracking-tight">
      <span className="text-[#f5b301]">{'★'.repeat(Math.max(0, Math.min(5, value)))}</span>
      <span className="text-gg-line">{'★'.repeat(5 - Math.max(0, Math.min(5, value)))}</span>
    </span>
  )
}
