'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useLang } from '@/lib/LanguageContext'
import { CART_INPUT, CART_LABEL, CartAlert } from '@/components/consumer/CartParts'
import { ORDER_PRIMARY, OrderSheet } from '@/components/consumer/OrderParts'
import { REPORT_DETAILS_MAX, REPORT_REASONS, type ReportReason, type ReportTarget } from '@/lib/contentReports'

/* A small "Report" on a product, a seller's page or a review (Google Play). It
 * goes to a moderator; nothing is hidden until they decide. */

const WHAT: Record<ReportTarget, { link: [string, string]; title: [string, string] }> = {
  product: { link: ['Report this product', 'ఈ ఉత్పత్తిని రిపోర్ట్ చేయండి'], title: ['Report this product', 'ఉత్పత్తిని రిపోర్ట్ చేయండి'] },
  seller: { link: ['Report this seller', 'ఈ అమ్మకందారుని రిపోర్ట్ చేయండి'], title: ['Report this seller', 'అమ్మకందారుని రిపోర్ట్ చేయండి'] },
  farm_review: { link: ['Report', 'రిపోర్ట్'], title: ['Report this review', 'సమీక్షను రిపోర్ట్ చేయండి'] },
  product_review: { link: ['Report', 'రిపోర్ట్'], title: ['Report this review', 'సమీక్షను రిపోర్ట్ చేయండి'] },
}

export default function ReportLink({ type, id, className = '' }: { type: ReportTarget; id: string; className?: string }) {
  const { L } = useLang()
  const [open, setOpen] = useState(false)
  const review = type === 'farm_review' || type === 'product_review'
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={L(...WHAT[type].title)}
        className={`inline-flex min-h-[40px] items-center gap-1.5 text-gg-muted active:opacity-70 ${review ? 'text-[12px]' : 'text-[13px]'} ${className}`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 21V4" /><path d="M5 4.500h12l-2.500 4 2.500 4H5" /></svg>
        <span className="underline underline-offset-2">{L(...WHAT[type].link)}</span>
      </button>
      {/* On the page itself, so no card or popup around the link can clip it. */}
      {open && createPortal(<ReportSheet type={type} id={id} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

function ReportSheet({ type, id, onClose }: { type: ReportTarget; id: string; onClose: () => void }) {
  const { L } = useLang()
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const send = async () => {
    if (!reason) { setError(L('Please choose a reason.', 'కారణం ఎంచుకోండి.')); return }
    setSending(true)
    setError('')
    const r = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ type, id, reason, details: details.trim() || null }),
    }).catch(() => null)
    setSending(false)
    if (r?.ok) { setSent(true); return }
    setError(r?.status === 429
      ? L('Too many reports. Please try again later.', 'చాలా రిపోర్టులు పంపారు. కాసేపటి తర్వాత ప్రయత్నించండి.')
      : L('Could not send. Please try again.', 'పంపలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
  }

  return (
    <OrderSheet title={L(...WHAT[type].title)} onClose={onClose} locked={sending}>
      {sent ? (
        <>
          <p role="status" className="rounded-2xl bg-gg-success-bg px-4 py-4 text-center text-[14px] font-semibold text-gg-on-success-bg">
            {L('Thank you. Our team will check it.', 'ధన్యవాదాలు. మా బృందం పరిశీలిస్తుంది.')}
          </p>
          <button type="button" onClick={onClose} className={ORDER_PRIMARY}>{L('Close', 'మూసివేయి')}</button>
        </>
      ) : (
        <>
          <fieldset>
            <legend className={CART_LABEL}>{L('What is wrong?', 'సమస్య ఏమిటి?')}</legend>
            <div className="divide-y divide-gg-line/60 rounded-2xl border border-gg-line bg-white">
              {REPORT_REASONS.map((r) => (
                <label key={r.value} className="flex min-h-[48px] cursor-pointer items-center gap-3 px-4 py-2 text-[15px] text-gg-primary">
                  <input type="radio" name="report-reason" checked={reason === r.value} onChange={() => { setReason(r.value); setError('') }} className="h-5 w-5 flex-shrink-0 accent-gg-primary" />
                  {L(r.en, r.te)}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="report-details" className={CART_LABEL}>{L('Tell us more (optional)', 'మరిన్ని వివరాలు (ఐచ్ఛికం)')}</label>
            <textarea id="report-details" value={details} onChange={(e) => setDetails(e.target.value.slice(0, REPORT_DETAILS_MAX))} rows={2} className={`${CART_INPUT} resize-none bg-white text-[16px]`} />
          </div>
          {error && <CartAlert>{error}</CartAlert>}
          <button type="button" onClick={() => void send()} disabled={sending} className={ORDER_PRIMARY}>
            {sending ? L('Sending…', 'పంపుతోంది…') : L('Send report', 'రిపోర్ట్ పంపండి')}
          </button>
        </>
      )}
    </OrderSheet>
  )
}
