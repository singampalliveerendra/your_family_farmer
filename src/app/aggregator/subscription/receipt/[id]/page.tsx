'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { useLang } from '@/lib/LanguageContext'
import { requireFarmerSession } from '@/lib/farmer-auth-client'
import { CART_CARD } from '@/components/consumer/CartParts'
import { OrderLoading, OrderNotice, OrdersHeader, ReceiptIcon } from '@/components/consumer/OrderParts'
import { BTN_PRIMARY } from '@/components/farmer/SellerParts'
import { receiptDate, type Msg } from '@/lib/orderReceipt'
import { buildSubscriptionReceipt, type ReceiptSub, type SubscriptionReceipt } from '@/lib/subscriptionReceipt'

// The receipt for one subscription payment, saved as a PDF with the phone's
// own print screen — the same approach as the order receipt
// (/farmer/dashboard/orders/[id]/receipt): Telugu prints correctly and no
// library is needed. Rows come from the aggregator's own
// /api/aggregator/subscription, so nobody can open another's receipt.

export default function SubscriptionReceiptPage() {
  const params = useParams<{ id: string }>()
  const id = typeof params?.id === 'string' ? params.id : ''
  const { lang, L } = useLang()
  const t = (m: Msg) => m[lang === 'te' ? 'te' : 'en']
  const [r, setR] = useState<SubscriptionReceipt | null>(null)
  const [seller, setSeller] = useState<{ name?: string; village?: string; phone?: string } | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading')

  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    void (async () => {
      const me = await requireFarmerSession()
      if (!me || cancelled) return
      const [res, who] = await Promise.all([
        fetch('/api/aggregator/subscription', { credentials: 'same-origin', cache: 'no-store' }).then((x) => (x.ok ? x.json() : null)).catch(() => null),
        // Own profile from the server: the phone is not public (security fix).
        fetch('/api/farmer/profile', { credentials: 'same-origin', cache: 'no-store' }).then((x) => (x.ok ? x.json() : null)).then((j) => ({ data: j?.farmer ?? null })).catch(() => ({ data: null })),
      ])
      if (cancelled) return
      // No answer is not the same as no receipt.
      if (!res || res.configured === false) { setState('failed'); return }
      const row = ((res.subscriptions ?? []) as ReceiptSub[]).find((s) => s.id === id)
      const built = row ? buildSubscriptionReceipt(row) : null
      if (!built) { setState('missing'); return }
      setR(built)
      setSeller((who.data ?? null) as typeof seller)
      setState('ready')
    })()
    return () => { cancelled = true }
  }, [id, attempt])

  useEffect(() => {
    if (!r) return
    const before = document.title
    document.title = r.fileName
    return () => { document.title = before }
  }, [r])

  return (
    <main className="min-h-screen bg-gg-surface pb-24 text-gg-primary print:bg-white print:pb-0">
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          html, body { background: #fff !important; }
          body *:not(:has(#yff-receipt)):not(#yff-receipt):not(#yff-receipt *) { display: none !important; }
          main { min-height: 0 !important; padding: 0 !important; }
          #yff-receipt { box-shadow: none !important; border: 0 !important; border-radius: 0 !important; padding: 0 !important; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <OrdersHeader title={L('Subscription receipt', 'సబ్‌స్క్రిప్షన్ రసీదు')} fallback="/aggregator/subscription" />

      <div className="mx-auto max-w-lg space-y-3 px-4 pt-4 print:m-0 print:max-w-none print:p-0">
        {state === 'loading' && <OrderLoading />}
        {state === 'failed' && (
          <OrderNotice title={L('Could not load the receipt. Please check your internet.', 'రసీదు లోడ్ కాలేదు. మీ ఇంటర్నెట్ చూడండి.')}>
            <button type="button" onClick={() => { setState('loading'); setAttempt((n) => n + 1) }} className={`${BTN_PRIMARY} w-full`}>{L('Try again', 'మళ్లీ ప్రయత్నించండి')}</button>
          </OrderNotice>
        )}
        {state === 'missing' && (
          <OrderNotice icon={<ReceiptIcon size={28} />} title={L('Receipt not found', 'రసీదు కనబడలేదు')}>
            <Link href="/aggregator/subscription" className={`${BTN_PRIMARY} w-full`}>{L('Back to your plan', 'మీ ప్లాన్‌కు తిరిగి')}</Link>
          </OrderNotice>
        )}
        {r && (
          <p className="text-[13px] leading-snug text-gg-muted print:hidden">{L('Tap Download PDF, then choose “Save as PDF”.', '“PDF డౌన్‌లోడ్” నొక్కి, తర్వాత “Save as PDF” ఎంచుకోండి.')}</p>
        )}
        {r && (
          <article id="yff-receipt" className={`${CART_CARD} p-5 text-gg-primary`}>
            <header className="flex items-start justify-between gap-3 border-b border-gg-primary pb-4">
              <div>
                <p className="gg-serif whitespace-nowrap text-[20px] font-semibold leading-none">Go Grameen</p>
                <p className="mt-1.5 text-[12px] text-gg-muted">gogrameen.in</p>
              </div>
              <div className="text-right">
                <p className="text-[12px] font-medium text-gg-muted">{L('Subscription receipt', 'సబ్‌స్క్రిప్షన్ రసీదు')}</p>
                <p className="mt-0.5 break-all text-[13px] font-semibold tabular-nums">{r.number}</p>
                <p className="mt-0.5 text-[12px] text-gg-muted">{r.issuedAt}</p>
              </div>
            </header>

            <section className="mt-4 text-[14px]">
              <p className="text-[12px] font-medium text-gg-muted">{L('Billed to', 'ఎవరికి')} · {L('Aggregator', 'అగ్రిగేటర్')}</p>
              <p className="mt-0.5 text-[15px] font-semibold">{seller?.name || '—'}</p>
              {seller?.village && <p className="text-[13px] text-gg-muted">{seller.village}</p>}
              {seller?.phone && <p className="text-[13px] text-gg-muted">+91 {seller.phone}</p>}
            </section>

            <section className="mt-4 rounded-xl bg-gg-sage p-3.5 text-[14px]">
              <p className="text-[15px] font-semibold">{r.planName}</p>
              <p className="mt-0.5 text-[13px] text-gg-muted">
                {t(r.kind)}{r.duration ? ` · ${t(r.duration)}` : ''}
              </p>
              <p className="mt-1 text-[13px] text-gg-muted">{L('Valid', 'చెల్లుబాటు')}: {r.period.from} – {r.period.to}</p>
            </section>

            <section className="mt-4 space-y-1.5 text-[14px] sm:ml-auto sm:max-w-[320px] print:ml-auto print:max-w-[320px]">
              {r.lines.map((l) => (
                <div key={l.label.en} className="flex justify-between gap-3">
                  <span className="text-gg-muted">{t(l.label)}</span>
                  <span className={`font-semibold ${l.tone === 'saving' ? 'text-gg-success' : ''}`}>{l.value}</span>
                </div>
              ))}
              <div className="flex justify-between gap-3 border-t border-gg-primary pt-2 text-[17px]">
                <span className="font-semibold">{L('Total paid', 'మొత్తం చెల్లింపు')}</span>
                <span className="font-bold tabular-nums">{r.total}</span>
              </div>
            </section>

            <dl className="mt-5 space-y-1 text-[14px]">
              {r.payment.map((p) => (
                <div key={p.label.en} className="flex gap-2">
                  <dt className="shrink-0 text-gg-muted">{t(p.label)}:</dt>
                  <dd className="min-w-0 break-words font-semibold">{typeof p.value === 'string' ? p.value : t(p.value)}</dd>
                </div>
              ))}
            </dl>

            <footer className="mt-5 border-t border-gg-line/60 pt-3 text-[12px] leading-snug text-gg-muted">
              <p>{L('No refunds or part payments. Computer-generated receipt — no signature needed. This is not a GST invoice.', 'రీఫండ్‌లు, పాక్షిక చెల్లింపులు లేవు. కంప్యూటర్ ద్వారా తయారైన రసీదు — సంతకం అవసరం లేదు. ఇది GST ఇన్వాయిస్ కాదు.')}</p>
              <p className="mt-0.5">{L('Generated on', 'తయారైన తేదీ')} {receiptDate(new Date().toISOString())}</p>
            </footer>
          </article>
        )}
      </div>

      {r && (
        <div className="fixed inset-x-0 bottom-[calc(80px+env(safe-area-inset-bottom,0px))] mx-auto max-w-lg px-4 print:hidden">
          <button type="button" onClick={() => window.print()} className={`${BTN_PRIMARY} w-full shadow-lg`}>
            {L('Download PDF', 'PDF డౌన్‌లోడ్')}
          </button>
        </div>
      )}
    </main>
  )
}
