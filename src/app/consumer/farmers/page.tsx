'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useLang } from '@/lib/LanguageContext'
import { localizeWithCopy } from '@/lib/textTranslations'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import { formatDistance } from '@/lib/location'
import { rankFarmers, type FarmerCard, type RankedFarmer } from '@/lib/farmersTab'
import { CART_CARD } from '@/components/consumer/CartParts'
import { ORDER_PLAIN, OrderNotice, OrdersHeader, OrderTag } from '@/components/consumer/OrderParts'
import { FarmerFace, SearchIcon } from '@/components/farmer/ProfileParts'

// The Farmers tab: who you buy from. The farmers you follow come first, then
// everyone else, nearest first once a location is set on the home page. This is
// what sets the app apart from a plain shop — buyers know their farmer.
export default function ConsumerFarmersPage() {
  const { L } = useLang()
  const { state, openAuth } = useConsumerAuth()
  const [farmers, setFarmers] = useState<FarmerCard[] | null>(null)
  const [followingIds, setFollowingIds] = useState<string[]>([])
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')

  // The location the buyer set on the home page (same keys it writes).
  const [origin, setOrigin] = useState<{ lat: number; lng: number } | null>(null)
  useEffect(() => {
    try {
      const lat = Number(localStorage.getItem('yff_consumer_lat'))
      const lng = Number(localStorage.getItem('yff_consumer_lng'))
      if (lat && lng) setOrigin({ lat, lng })
    } catch { /* storage blocked */ }
  }, [])

  // The farmer list is the same for everyone (CDN-cached), so it loads once.
  useEffect(() => {
    let cancelled = false
    fetch('/api/consumer/farmers')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { if (!cancelled) setFarmers(Array.isArray(j?.farmers) ? j.farmers : []) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [attempt])

  // Who this buyer follows is personal: asked only once signed in, and again on
  // sign-in so "Farmers you follow" fills in without a reload.
  useEffect(() => {
    if (state.status !== 'authenticated') { setFollowingIds([]); return }
    let cancelled = false
    fetch('/api/consumer/follows', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!cancelled && Array.isArray(j?.followingIds)) setFollowingIds(j.followingIds) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [state.status])

  const { following, others } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (farmers ?? []).filter((f) =>
      !q || [f.name, f.village, f.district].some((v) => v?.toLowerCase().includes(q)),
    )
    return rankFarmers(list, followingIds, origin)
  }, [farmers, followingIds, origin, query])

  return (
    <main className="min-h-screen bg-gg-surface">
      <OrdersHeader title={L('Your farmers', 'మీ రైతులు')} fallback="/consumer" />

      <div className="max-w-lg mx-auto px-4 py-4 space-y-6">
        <label className="flex items-center gap-2 min-h-[48px] px-4 rounded-full bg-white border border-gg-line text-gg-muted focus-within:border-gg-primary">
          <SearchIcon />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={L('Search farmer or village', 'రైతు లేదా ఊరు వెతకండి')}
            placeholder={L('Search farmer or village', 'రైతు లేదా ఊరు వెతకండి')}
            className="flex-1 min-w-0 bg-transparent text-[16px] text-gg-primary placeholder:text-gg-muted outline-none"
          />
        </label>

        {failed ? (
          <OrderNotice title={L('Could not load farmers. Check your connection.', 'రైతులను లోడ్ చేయలేకపోయాం. కనెక్షన్ చూడండి.')}>
            <button type="button" onClick={() => { setFailed(false); setAttempt((n) => n + 1) }} className={ORDER_PLAIN}>{L('Try again', 'మళ్లీ ప్రయత్నించండి')}</button>
          </OrderNotice>
        ) : farmers === null ? (
          <div role="status" aria-label={L('Loading...', 'లోడ్ అవుతోంది')} className="space-y-3">
            {[0, 1, 2, 3].map((i) => <div key={i} className={`${CART_CARD} h-24 animate-pulse`} />)}
          </div>
        ) : (
          <>
            <section>
              <h2 className={HEADING}>{L('Farmers you follow', 'మీరు ఫాలో చేసే రైతులు')}</h2>
              {following.length > 0 ? (
                <FarmerList farmers={following} />
              ) : (
                <div className="rounded-2xl bg-gg-sage px-4 py-3 text-[14px] text-gg-muted leading-snug">
                  {state.status === 'authenticated' ? (
                    L('You don’t follow anyone yet. Open a farmer below and tap Follow.', 'మీరు ఇంకా ఎవరినీ ఫాలో చేయలేదు. కింద ఒక రైతును తెరిచి Follow నొక్కండి.')
                  ) : (
                    <span className="flex items-center justify-between gap-3">
                      {L('Log in to follow farmers and see them here.', 'రైతులను ఫాలో చేయడానికి లాగిన్ అవ్వండి.')}
                      <button type="button" onClick={() => openAuth()} className="min-h-[44px] px-4 rounded-full bg-gg-primary text-white font-semibold whitespace-nowrap">{L('Log in', 'లాగిన్')}</button>
                    </span>
                  )}
                </div>
              )}
            </section>

            <section>
              <h2 className={HEADING}>{origin ? L('Farmers near you', 'మీ దగ్గర రైతులు') : L('All farmers', 'అందరు రైతులు')}</h2>
              {others.length > 0 ? (
                <FarmerList farmers={others} />
              ) : (
                <p className="text-[14px] text-center text-gg-muted py-6">{L('No farmers found.', 'రైతులు కనిపించలేదు.')}</p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  )
}

const HEADING = 'gg-serif text-[19px] font-semibold text-gg-primary leading-tight mb-3'

function FarmerList({ farmers }: { farmers: RankedFarmer[] }) {
  const { L, lang } = useLang()
  return (
    <ul className="space-y-3">
      {farmers.map((f) => {
        const aggregator = f.account_type === 'aggregator'
        const place = [f.village, f.district].filter(Boolean).join(', ')
        return (
          <li key={f.id}>
            <Link href={`/farmer/${f.slug}`} className={`${CART_CARD} p-3 block active:bg-gg-surface-low`}>
              <span className="flex items-center gap-3">
                <FarmerFace name={f.name} photo={f.photo_url} className="w-14 h-14 text-[19px]" />
                <span className="flex-1 min-w-0">
                  <span className="gg-serif block text-[17px] font-semibold text-gg-primary leading-snug break-words">{f.name}</span>
                  {place && <span className="block text-[13px] text-gg-muted leading-snug truncate">{place}</span>}
                  <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-gg-muted">
                    {f.rating_avg ? <><span className="font-semibold text-gg-primary">{Number(f.rating_avg).toFixed(1)} <span className="text-[#f5b301]">★</span></span><span aria-hidden>·</span></> : null}
                    <span>{f.listing_count} {L(f.listing_count === 1 ? 'item' : 'items', 'వస్తువులు')}</span>
                    {f.follower_count > 0 && <><span aria-hidden>·</span><span>{f.follower_count} {L(f.follower_count === 1 ? 'follower' : 'followers', 'ఫాలోయర్లు')}</span></>}
                  </span>
                  {(aggregator || f.distanceKm != null) && (
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      {f.distanceKm != null && <OrderTag tone="info">{formatDistance(f.distanceKm, L)}</OrderTag>}
                      {aggregator && <OrderTag tone="plain">{L('Aggregator', 'సమీకరణదారు')}</OrderTag>}
                    </span>
                  )}
                </span>
                <span aria-hidden className="text-gg-muted text-xl leading-none">›</span>
              </span>
              {f.grow_text && (
                <span className="mt-3 pt-3 border-t border-gg-line/60 block">
                  <span className="block text-[13px] font-semibold text-gg-primary">
                    {f.grow_source === 'aggregate'
                      ? L('How we aggregate', 'మేము ఎలా సేకరిస్తాము')
                      : f.grow_source === 'story'
                        ? L('Our story', 'మా కథ')
                        : L('How we grow', 'మేము ఎలా పండిస్తాము')}
                  </span>
                  <span className="mt-0.5 text-[13px] text-gg-muted leading-snug line-clamp-2">{localizeWithCopy(f.grow_text, lang, f.grow_copy)}</span>
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
