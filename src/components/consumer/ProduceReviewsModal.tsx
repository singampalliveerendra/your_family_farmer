'use client'

import { useEffect, useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import ReportLink from '@/components/ReportLink'

type Review = {
  id: string
  reviewer_name: string
  star_rating: number
  review_text: string | null
  created_at: string
}

// Bottom-sheet listing all buyer reviews for a produce. Opened from a produce
// card's rating chip. Reviews come from GET /api/produce-reviews.
export default function ProduceReviewsModal({
  listingId,
  produceName,
  onClose,
}: {
  listingId: string
  produceName: string
  onClose: () => void
}) {
  const { L } = useLang()
  const [reviews, setReviews] = useState<Review[]>([])
  const [avg, setAvg] = useState<number | null>(null)
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)

  // Lock the page behind the sheet while it's open. Without this the background
  // keeps scrolling and the mobile browser's dynamic toolbar shifts, so the
  // fixed overlay no longer reaches the visible bottom — leaving a gap where the
  // page peeks below the sheet.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  useEffect(() => {
    let alive = true
    fetch(`/api/produce-reviews?listing_id=${listingId}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return
        setReviews((j.reviews ?? []) as Review[])
        setAvg(j.rating_avg ?? null)
        setCount(j.review_count ?? 0)
      })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [listingId])

  return (
    <div role="dialog" aria-modal="true" aria-label={L('Buyer reviews', 'కొనుగోలుదారుల సమీక్షలు')} className="fixed inset-0 bg-gg-primary/40 z-[60] flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div
        className="bg-white rounded-t-[20px] sm:rounded-[20px] border-t border-gg-line w-full max-w-md max-h-[85dvh] overflow-y-auto overscroll-contain shadow-[0_-8px_24px_rgba(18,48,0,0.14)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white px-5 pt-3 pb-3 border-b border-gg-line/60">
          <div aria-hidden className="w-10 h-1 rounded-full bg-gg-line mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="gg-serif text-[20px] font-semibold text-gg-primary leading-tight truncate">{produceName}</h3>
              <p className="text-[13px] text-gg-muted mt-0.5">
                {avg != null && count > 0
                  ? <><span className="font-semibold text-gg-primary">{avg.toFixed(1)} ★</span> · {count} {count === 1 ? L('review', 'సమీక్ష') : L('reviews', 'సమీక్షలు')}</>
                  : L('Buyer reviews', 'కొనుగోలుదారుల సమీక్షలు')}
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label={L('Close', 'మూసివేయి')} className="w-11 h-11 rounded-full bg-gg-surface border border-gg-line text-gg-primary flex items-center justify-center flex-shrink-0 active:bg-gg-sage">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
        </div>

        <div className="px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] divide-y divide-gg-line/60">
          {loading ? (
            <p className="text-center text-[14px] text-gg-muted py-8">{L('Loading…', 'లోడ్ అవుతోంది…')}</p>
          ) : reviews.length === 0 ? (
            <p className="text-center text-[14px] text-gg-muted py-8">{L('No reviews yet.', 'ఇంకా సమీక్షలు లేవు.')}</p>
          ) : (
            reviews.map((r) => (
              <article key={r.id} className="py-3.5 space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14px] font-semibold text-gg-primary truncate">{r.reviewer_name}</span>
                  <span className="text-[12px] text-gg-muted whitespace-nowrap">
                    {new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                </div>
                <p role="img" aria-label={L(`${r.star_rating} out of 5 stars`, `5 లో ${r.star_rating} నక్షత్రాలు`)} className="text-[15px] leading-none tracking-[2px]">
                  <span className="text-gg-primary">{'★'.repeat(r.star_rating)}</span><span className="text-gg-line">{'★'.repeat(Math.max(0, 5 - r.star_rating))}</span>
                </p>
                {r.review_text && <p className="text-[13px] text-gg-muted leading-relaxed break-words">{r.review_text}</p>}
                <ReportLink type="product_review" id={r.id} className="-mb-2" />
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
