'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { requireFarmerSession } from '@/lib/farmer-auth-client'
import PlanCard from '@/components/PlanCard'
import Icon from '@/components/home/Icon'
import { CART_CARD } from '@/components/consumer/CartParts'
import { OrderLoading, OrderNotice, OrderSheet, OrderTag, OrdersHeader, ReceiptIcon } from '@/components/consumer/OrderParts'
import { BTN_PRIMARY, BTN_TEXT, RowChevron, SELLER_CARD, TagIcon } from '@/components/farmer/SellerParts'
import { useBackToClose } from '@/lib/useBackToClose'
import { PLAN_KIND_LABELS, accessOf, inr, isPlanKind, planPrice, sortPlans, unlocksSelling, type PlanKind, type PlanRow, type SubscriptionRow } from '@/lib/subscriptionPlans'
import { currentCoverEnd, standingOf, type StartMode } from '@/lib/subscriptionLifecycle'
import { hasReceipt } from '@/lib/subscriptionReceipt'
import { paySubscription, startSubscription } from '@/lib/subscriptionCheckout'

/* /aggregator/subscription — the aggregator's plan screen (Phase 4):
 *   where they stand (Buying / Selling, until when, ending soon, ended),
 *   the plans on offer with Subscribe, a "start now or after the current plan"
 *   choice when they already hold one (no refunds, no part payments — decision
 *   2026-11-04), payment through Cashfree, and every past plan with its
 *   receipt. A ₹0 plan starts at once. The server re-prices every purchase;
 *   nothing on this screen decides what is charged. */

type Sub = SubscriptionRow & { amount_paid?: number | string | null; receipt_no?: string | null; created_at?: string; plan_name?: string | null }
type Phase = { kind: 'idle' } | { kind: 'busy'; text: string } | { kind: 'done'; subscriptionId: string } | { kind: 'error'; text: string } | { kind: 'wait'; text: string }

const H2 = 'gg-serif text-[20px] font-semibold leading-tight text-gg-primary'
const CHOICE = 'block w-full rounded-2xl border-2 bg-white p-4 text-left text-gg-primary active:bg-gg-surface-low'
const fmt = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : ''

export default function AggregatorSubscriptionPage() {
  const { lang, L } = useLang()
  const lg = lang === 'te' ? 'te' : 'en'
  const [state, setState] = useState<'loading' | 'ready' | 'notAggregator' | 'off' | 'failed'>('loading')
  const [plans, setPlans] = useState<PlanRow[]>([])
  const [subs, setSubs] = useState<Sub[]>([])
  const [ask, setAsk] = useState<{ plan: PlanRow; currentEnd: string } | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })

  useBackToClose(!!ask, () => setAsk(null))

  // Once the plans are on screen a failed refresh keeps them (and the message
  // about the payment that was just made) instead of blanking the page.
  const load = useCallback(async () => {
    const r = await fetch('/api/aggregator/subscription', { credentials: 'same-origin', cache: 'no-store' }).catch(() => null)
    if (r?.status === 401) { setState('notAggregator'); return }
    const j = r?.ok ? await r.json().catch(() => null) : null
    if (!j) { setState((s) => (s === 'ready' ? s : 'failed')); return }
    if (j.configured === false) { setState((s) => (s === 'ready' ? s : 'off')); return }
    setPlans((j.plans ?? []) as PlanRow[])
    setSubs((j.subscriptions ?? []) as Sub[])
    setState('ready')
  }, [])

  const open = useCallback(async () => {
    const id = await requireFarmerSession()
    if (id) await load()
  }, [load])

  useEffect(() => { void (async () => { await open() })() }, [open])

  // The message sits at the top, next to the plan's new status; the button that
  // was tapped may be two cards further down.
  const messageRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (phase.kind !== 'idle') messageRef.current?.scrollIntoView({ block: 'center' })
  }, [phase.kind])

  const now = new Date()
  const access = accessOf(subs, now)
  const standing = standingOf(subs, now)
  const list = sortPlans(plans, now)
  const past = subs.filter((s) => s.status !== 'pending')
  const everSold = past.some((s) => isPlanKind(s.kind) && unlocksSelling(s.kind))
  const days = (n: number) => (n === 1 ? L('1 day', '1 రోజు') : L(`${n} days`, `${n} రోజులు`))

  const choose = (plan: PlanRow) => {
    if (!isPlanKind(plan.kind)) return
    const cover = currentCoverEnd(subs, plan.kind as PlanKind, now)
    if (cover.endsAt) setAsk({ plan, currentEnd: cover.endsAt })
    else void buy(plan, 'now')
  }

  const buy = async (plan: PlanRow, mode: StartMode) => {
    setAsk(null)
    setPhase({ kind: 'busy', text: L('Starting…', 'మొదలవుతోంది…') })
    const s = await startSubscription(plan.id, mode)
    if (!s.ok) { setPhase({ kind: 'error', text: s.error }); return }
    if (s.free) { await load(); setPhase({ kind: 'done', subscriptionId: s.subscriptionId }); return }
    setPhase({ kind: 'busy', text: L('Opening secure payment…', 'సురక్షిత చెల్లింపు తెరుస్తోంది…') })
    const out = await paySubscription(s, () => setPhase({ kind: 'busy', text: L('Confirming your payment…', 'మీ చెల్లింపు ధృవీకరిస్తోంది…') }))
    await load()
    if (out.kind === 'active') setPhase({ kind: 'done', subscriptionId: out.subscriptionId })
    else if (out.kind === 'unpaid') setPhase({ kind: 'error', text: L('Payment was not completed. No money was taken — you can try again.', 'చెల్లింపు పూర్తి కాలేదు. డబ్బు తీసుకోలేదు — మళ్లీ ప్రయత్నించవచ్చు.') })
    else if (out.kind === 'processing') setPhase({ kind: 'wait', text: L('Your bank is still confirming. If money was taken, your plan starts by itself within a few minutes — please check back.', 'మీ బ్యాంక్ ఇంకా ధృవీకరిస్తోంది. డబ్బు తీసుకుంటే, కొన్ని నిమిషాల్లో మీ ప్లాన్ దానంతటదే మొదలవుతుంది — మళ్లీ చూడండి.') })
    else setPhase({ kind: 'error', text: out.error })
  }

  const header = <OrdersHeader title={L('Your plan', 'మీ ప్లాన్')} fallback="/aggregator/dashboard" />

  if (state === 'notAggregator') {
    return (
      <main className="min-h-screen bg-gg-surface text-gg-primary">
        {header}
        <OrderNotice icon={<TagIcon />} title={L('Plans are for aggregators', 'ప్లాన్లు అగ్రిగేటర్ల కోసం')}>
          <p className="-mt-3 mb-5 text-[14px] leading-snug text-gg-muted">{L('Farmers never pay — your account is free, always.', 'రైతులు ఎప్పుడూ చెల్లించరు — మీ ఖాతా ఎప్పటికీ ఉచితం.')}</p>
          <Link href="/aggregator/login?next=/aggregator/subscription" className={`${BTN_PRIMARY} w-full`}>
            {L('Log in as aggregator', 'అగ్రిగేటర్‌గా లాగిన్')}
          </Link>
        </OrderNotice>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gg-surface pb-8 text-gg-primary">
      {header}

      <div className="mx-auto max-w-lg space-y-4 px-4 pt-4">
        {state === 'loading' ? (
          <OrderLoading />
        ) : state === 'failed' ? (
          <OrderNotice title={L('Could not load your plan. Please check your internet.', 'మీ ప్లాన్ లోడ్ కాలేదు. మీ ఇంటర్నెట్ చూడండి.')}>
            <button type="button" onClick={() => { setState('loading'); void open() }} className={`${BTN_PRIMARY} w-full`}>{L('Try again', 'మళ్లీ ప్రయత్నించండి')}</button>
          </OrderNotice>
        ) : state === 'off' ? (
          <OrderNotice icon={<TagIcon />} title={L('Plans are not open yet. Please check back soon.', 'ప్లాన్లు ఇంకా మొదలవలేదు. త్వరలో మళ్లీ చూడండి.')} />
        ) : (
          <>
            {/* Where they stand */}
            <section className={`${CART_CARD} overflow-hidden`} aria-label={L('Plan status', 'ప్లాన్ స్థితి')}>
              <div className="p-4">
                <div className="flex flex-wrap gap-2">
                  <Unlock on={access.buying} label={L('Buying', 'కొనుగోలు')} />
                  <Unlock on={access.selling} label={L('Selling', 'అమ్మకం')} />
                </div>
                {standing.state === 'forever' && <p className={`${H2} mt-3`}>{L('Free forever — nothing to pay.', 'ఎప్పటికీ ఉచితం — చెల్లించాల్సింది ఏమీ లేదు.')}</p>}
                {standing.state === 'none' && <p className={`${H2} mt-3`}>{L('You have no plan yet. Choose one below.', 'మీకు ఇంకా ప్లాన్ లేదు. కింద ఒకటి ఎంచుకోండి.')}</p>}
                {standing.state === 'active' && (
                  <>
                    <p className={`${H2} mt-3`}>{L(`Active until ${fmt(standing.endsAt)}`, `${fmt(standing.endsAt)} వరకు`)}</p>
                    <p className="mt-1 text-[14px] text-gg-muted">{L(`${days(standing.daysLeft)} left`, `${days(standing.daysLeft)} మిగిలాయి`)}</p>
                  </>
                )}
                {standing.state === 'ending' && (
                  <p className="mt-3 rounded-xl bg-gg-warn-bg px-3.5 py-3 text-[14px] font-medium leading-snug text-gg-on-warn-bg">
                    {L(`Your plan ends on ${fmt(standing.endsAt)} (${days(standing.daysLeft)}). Renew below to keep going.`, `మీ ప్లాన్ ${fmt(standing.endsAt)}న ముగుస్తుంది (${days(standing.daysLeft)}). కొనసాగించడానికి కింద రీన్యూ చేయండి.`)}
                    {access.selling && L(' After that, buyers won’t see your produce.', ' ఆ తర్వాత కొనుగోలుదారులకు మీ ఉత్పత్తులు కనిపించవు.')}
                  </p>
                )}
                {standing.state === 'expired' && (
                  <p className="mt-3 rounded-xl bg-red-50 px-3.5 py-3 text-[14px] font-medium leading-snug text-red-800">
                    {L(`Your plan ended on ${fmt(standing.endedAt)}.`, `మీ ప్లాన్ ${fmt(standing.endedAt)}న ముగిసింది.`)}{' '}
                    {everSold
                      ? L('Buyers can’t see your produce now — renew to show it again.', 'ఇప్పుడు కొనుగోలుదారులకు మీ ఉత్పత్తులు కనిపించవు — మళ్ళీ చూపించడానికి రీన్యూ చేయండి.')
                      : L('Renew below to buy in bulk again.', 'మళ్లీ బల్క్‌లో కొనడానికి కింద రీన్యూ చేయండి.')}
                  </p>
                )}
              </div>
              <Link href="/aggregator/market" className="flex min-h-[52px] items-center gap-3 border-t border-gg-line/50 px-4 py-2.5 text-[15px] font-semibold active:bg-gg-surface-low">
                <Icon name="box" className="h-5 w-5 shrink-0" />
                <span className="flex-1">{L('Open the bulk market', 'బల్క్ మార్కెట్ తెరవండి')}</span>
                <RowChevron />
              </Link>
            </section>

            {/* What happened just now */}
            {phase.kind !== 'idle' && (
              <div ref={messageRef}>
                {phase.kind === 'busy' && (
                  <p role="status" className={`${SELLER_CARD} flex items-center gap-3 text-[15px] font-semibold`}>
                    <span aria-hidden className="h-5 w-5 shrink-0 animate-spin rounded-full border-[3px] border-gg-primary border-t-transparent" /> {phase.text}
                  </p>
                )}
                {phase.kind === 'error' && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-[15px] font-semibold leading-snug text-red-800">{phase.text}</p>}
                {phase.kind === 'wait' && <p role="alert" className="rounded-2xl bg-gg-warn-bg p-4 text-[15px] font-semibold leading-snug text-gg-on-warn-bg">{phase.text}</p>}
                {phase.kind === 'done' && (
                  <div role="status" className="rounded-2xl bg-gg-success-bg px-4 pb-1.5 pt-4 text-gg-on-success-bg">
                    <p className="text-[16px] font-semibold">{L('Your plan is active. Thank you!', 'మీ ప్లాన్ ప్రారంభమైంది. ధన్యవాదాలు!')}</p>
                    <Link href={`/aggregator/subscription/receipt/${phase.subscriptionId}`} className={`${BTN_TEXT} underline underline-offset-4`}>
                      <ReceiptIcon /> {L('View receipt', 'రసీదు చూడండి')}
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Plans */}
            <section aria-labelledby="plans" className="pt-2">
              <h2 id="plans" className={H2}>{L('Choose a plan', 'ప్లాన్ ఎంచుకోండి')}</h2>
              {list.length === 0 ? (
                <p className={`${SELLER_CARD} mt-3 text-[14px] text-gg-muted`}>{L('No plans are on offer right now.', 'ప్రస్తుతం ప్లాన్లు అందుబాటులో లేవు.')}</p>
              ) : (
                <div className="mt-3 space-y-3">
                  {list.map((p) => {
                    const price = planPrice(p, now)
                    const coverForever = isPlanKind(p.kind) && currentCoverEnd(subs, p.kind as PlanKind, now).forever
                    return (
                      <PlanCard
                        key={p.id}
                        shop
                        plan={p}
                        lang={lg}
                        now={now}
                        footer={
                          coverForever ? (
                            <p className="rounded-xl bg-gg-success-bg px-3 py-3 text-center text-[14px] font-semibold text-gg-on-success-bg">{L('Included free for you', 'మీకు ఉచితంగా ఉంది')}</p>
                          ) : (
                            <button type="button" disabled={phase.kind === 'busy'} onClick={() => choose(p)} className={`${BTN_PRIMARY} w-full`}>
                              {price.free ? L('Start free plan', 'ఉచిత ప్లాన్ మొదలుపెట్టండి') : L(`Pay ${inr(price.price)} & start`, `${inr(price.price)} చెల్లించి మొదలుపెట్టండి`)}
                            </button>
                          )
                        }
                      />
                    )
                  })}
                </div>
              )}
              <p className="mt-3 text-[13px] leading-relaxed text-gg-muted">
                {L('Paid securely through Cashfree (UPI, cards, net banking). No refunds or part payments. We remind you on WhatsApp 3 days before a plan ends — nothing is charged automatically.', 'క్యాష్‌ఫ్రీ ద్వారా సురక్షితంగా చెల్లించండి (UPI, కార్డులు, నెట్ బ్యాంకింగ్). రీఫండ్‌లు, పాక్షిక చెల్లింపులు లేవు. ప్లాన్ ముగియడానికి 3 రోజుల ముందు వాట్సాప్‌లో గుర్తుచేస్తాం — ఆటోమేటిక్‌గా ఏమీ వసూలు చేయం.')}
              </p>
            </section>

            {/* History */}
            {past.length > 0 && (
              <section aria-labelledby="history" className="pt-2">
                <h2 id="history" className={H2}>{L('Your plans', 'మీ ప్లాన్లు')}</h2>
                <ul className={`${CART_CARD} mt-3 divide-y divide-gg-line/50`}>
                  {past.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="min-w-0">
                        <span className="block break-words text-[15px] font-semibold">{s.plan_name || (isPlanKind(s.kind) ? PLAN_KIND_LABELS[s.kind][lg] : s.kind)}</span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-gg-muted">
                          {s.ends_at ? `${fmt(s.starts_at)} – ${fmt(s.ends_at)}` : L('No end date', 'ముగింపు లేదు')}
                          {s.status === 'cancelled' ? ` · ${L('Switched off', 'ఆపివేయబడింది')}` : ''}
                          {Number(s.amount_paid) > 0 ? ` · ${inr(Number(s.amount_paid))}` : ''}
                        </span>
                      </span>
                      {hasReceipt({ source: s.source, status: s.status, receipt_no: s.receipt_no ?? null }) && (
                        <Link href={`/aggregator/subscription/receipt/${s.id}`} className={`${BTN_TEXT} shrink-0`}>
                          <ReceiptIcon /> {L('Receipt', 'రసీదు')}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      {/* Start now, or after the current plan? */}
      {ask && (
        <OrderSheet title={L('When should it start?', 'ఎప్పటి నుండి మొదలవ్వాలి?')} onClose={() => setAsk(null)}>
          <p className="text-[14px] text-gg-muted">
            {L(`You already have this until ${fmt(ask.currentEnd)}.`, `మీకు ఇది ఇప్పటికే ${fmt(ask.currentEnd)} వరకు ఉంది.`)}
          </p>
          <div className="space-y-3">
            <button type="button" onClick={() => void buy(ask.plan, 'after_current')} className={`${CHOICE} border-gg-primary`}>
              <span className="block text-[15px] font-semibold leading-snug">{L(`After my current plan (from ${fmt(ask.currentEnd)})`, `ప్రస్తుత ప్లాన్ తర్వాత (${fmt(ask.currentEnd)} నుండి)`)}</span>
              <span className="mt-1 block text-[13px] leading-snug text-gg-muted">{L('You keep every day you have already paid for.', 'మీరు చెల్లించిన ప్రతి రోజూ మీకే.')}</span>
            </button>
            <button type="button" onClick={() => void buy(ask.plan, 'now')} className={`${CHOICE} border-gg-line`}>
              <span className="block text-[15px] font-semibold leading-snug">{L('Start now at the full price', 'పూర్తి ధరతో ఇప్పుడే మొదలుపెట్టండి')}</span>
              <span className="mt-1 block text-[13px] leading-snug text-gg-muted">{L('The days left on your current plan are not refunded.', 'ప్రస్తుత ప్లాన్‌లో మిగిలిన రోజులకు రీఫండ్ ఉండదు.')}</span>
            </button>
          </div>
          <button type="button" onClick={() => setAsk(null)} className={`${BTN_TEXT} w-full justify-center`}>{L('Cancel', 'రద్దు')}</button>
        </OrderSheet>
      )}
    </main>
  )
}

function Unlock({ on, label }: { on: boolean; label: string }) {
  return (
    <OrderTag tone={on ? 'ok' : 'plain'}>
      <span className="inline-flex items-center gap-1.5 text-[13px]"><Icon name={on ? 'check' : 'lock'} className="h-4 w-4" strokeWidth={on ? 2.4 : 1.8} /> {label}</span>
    </OrderTag>
  )
}
