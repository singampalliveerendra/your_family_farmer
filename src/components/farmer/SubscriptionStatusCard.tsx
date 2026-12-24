'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { accessOf, type SubscriptionRow } from '@/lib/subscriptionPlans'
import { sellingEndsSoon, standingOf, type Standing } from '@/lib/subscriptionLifecycle'
import { planBadge } from '@/lib/planBadge'
import { needsSubscribeNudge } from '@/lib/planHighlight'
import SubscribeHighlight from '@/components/aggregator/SubscribeHighlight'
import { CART_CARD } from '@/components/consumer/CartParts'
import { BoxIcon, IconDot, RowChevron, TagIcon } from '@/components/farmer/SellerParts'
import type { PlanRow } from '@/lib/subscriptionPlans'

/* The aggregator dashboard's plan strip (Phase 4) and its two main actions —
 * the bulk market (Phase 5) and Sell your products — plus the selling-lock notice
 * (Phase 7). Redesigned 2026-11-05 on the client's word: the plan is one slim
 * line with a short badge on the right ("Free plan", "Till 12 Dec", "Renew"),
 * and Bulk market / Sell your products are two big buttons (shop look 2026-12-24)
 * (renamed from "Sell bulk" 2026-11-06: it opens the normal Add produce). The
 * "Shop as a consumer" card is gone — the bottom bar's "Shop as buyer" does
 * the same. 2026-11-27: the selling lock is gone — adding produce is always
 * allowed, and this card says when buyers can't see it / will stop seeing it
 * (7 days ahead). Shows nothing for farmers (they are free) or before the
 * subscription migration (the API answers configured: false). */

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })

export default function SubscriptionStatusCard({ onSellBulk }: { onSellBulk?: () => void }) {
  const { L } = useLang()
  const [subs, setSubs] = useState<SubscriptionRow[] | null>(null)
  const [plans, setPlans] = useState<PlanRow[]>([])

  useEffect(() => {
    let cancelled = false
    fetch('/api/aggregator/subscription', { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!cancelled && j?.configured) { setSubs((j.subscriptions ?? []) as SubscriptionRow[]); setPlans((j.plans ?? []) as PlanRow[]) } })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  if (!subs) return null
  const now = new Date()
  const s: Standing = standingOf(subs, now)
  const a = accessOf(subs, now)
  const badge = planBadge(s, L, fmt)
  const sellingEnd = sellingEndsSoon(subs, now)

  const tile = 'flex min-h-[128px] flex-col items-start justify-between gap-3 rounded-2xl p-4 text-left active:opacity-85'
  const sellClass = `${tile} bg-gg-primary text-white`
  const sellText = (note: string) => (
    <>
      <IconDot tone="onDark"><TagIcon /></IconDot>
      <span>
        <span className="block text-[16px] font-semibold leading-snug">{L('Sell your products', 'మీ ఉత్పత్తులు అమ్మండి')}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-white/80">{note}</span>
      </span>
    </>
  )

  return (
    <div className="space-y-3">
      {/* No plan, or one ending / ended: the big subscribe box comes first, so
          it can't be missed (client, 2026-11-05). Live and free-forever plans
          keep only the slim line below. */}
      {needsSubscribeNudge(s.state) && (
        <SubscribeHighlight plans={plans} where="dashboard" state={s.state as 'none' | 'expired' | 'ending'} href="/aggregator/subscription" />
      )}
      <Link
        href="/aggregator/subscription"
        className={`${CART_CARD} flex min-h-[56px] items-center gap-2.5 px-4 py-2.5 active:bg-gg-surface-low`}
      >
        <span className="flex-1 text-[15px] font-semibold text-gg-primary">{L('Your plan', 'మీ ప్లాన్')}</span>
        <span className="shrink-0 rounded-full px-3 py-1 text-[13px] font-semibold" style={{ background: badge.bg, color: badge.ink }}>
          {badge.text}
        </span>
        <RowChevron />
      </Link>

      {/* The two things an aggregator comes here for, side by side. */}
      <div className="grid grid-cols-2 gap-3">
        <Link href="/aggregator/market" className={`${tile} ${CART_CARD}`}>
          <IconDot><BoxIcon /></IconDot>
          <span>
            <span className="block text-[16px] font-semibold leading-snug text-gg-primary">{L('Bulk market', 'బల్క్ మార్కెట్')}</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-gg-muted">{L('Buy in bulk', 'బల్క్‌గా కొనండి')}</span>
          </span>
        </Link>
        {/* Adding produce is always allowed (2026-11-27); without a Selling
            plan it is simply not shown to buyers yet. */}
        {onSellBulk ? (
          <button type="button" onClick={onSellBulk} className={sellClass}>
            {sellText(a.selling ? L('Retail, wholesale or both', 'చిల్లర, హోల్‌సేల్ లేదా రెండూ') : L('Add now, shown after you subscribe', 'ఇప్పుడే జోడించండి, సబ్‌స్క్రైబ్ తర్వాత కనిపిస్తుంది'))}
          </button>
        ) : (
          <Link href="/aggregator/subscription" className={sellClass}>
            {sellText(L('Retail, wholesale or both', 'చిల్లర, హోల్‌సేల్ లేదా రెండూ'))}
          </Link>
        )}
      </div>

      {/* Without a Selling plan, buyers don't see any of their produce
          (src/lib/sellerVisibility.ts) — say so plainly. */}
      {!a.selling && (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-4 pb-1 pt-3 text-[14px] font-medium leading-snug text-red-800">
          {L('Buyers can’t see your produce right now. You can keep adding it — it shows to buyers once you take a Selling plan (or Buying + Selling).', 'ఇప్పుడు కొనుగోలుదారులకు మీ ఉత్పత్తులు కనిపించవు. మీరు జోడిస్తూ ఉండవచ్చు — సెల్లింగ్ ప్లాన్ (లేదా కొనుగోలు + అమ్మకం) తీసుకున్నాక అవి కనిపిస్తాయి.')}{' '}
          <Link href="/aggregator/subscription" className="flex min-h-[44px] w-fit items-center font-semibold underline underline-offset-2">{L('See plans', 'ప్లాన్లు చూడండి')}</Link>
        </p>
      )}
      {/* The 7-day warning: when their produce will drop off the buyer screens. */}
      {sellingEnd && (
        <p className="rounded-2xl bg-gg-warn-bg px-4 pb-1 pt-3 text-[14px] font-medium leading-snug text-gg-on-warn-bg">
          {L(
            `Your Selling plan ends on ${fmt(sellingEnd.endsAt)} (${sellingEnd.daysLeft} ${sellingEnd.daysLeft === 1 ? 'day' : 'days'} left). After that, buyers won’t see your produce.`,
            `మీ సెల్లింగ్ ప్లాన్ ${fmt(sellingEnd.endsAt)}న ముగుస్తుంది (${sellingEnd.daysLeft} రోజులు మిగిలాయి). ఆ తర్వాత కొనుగోలుదారులకు మీ ఉత్పత్తులు కనిపించవు.`,
          )}{' '}
          <Link href="/aggregator/subscription" className="flex min-h-[44px] w-fit items-center font-semibold underline underline-offset-2">{L('Renew now', 'ఇప్పుడే రీన్యూ')}</Link>
        </p>
      )}
    </div>
  )
}
