'use client'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import ViewProfilePill from '@/components/produce/ViewProfilePill'
import { useLang } from '@/lib/LanguageContext'
import { useCart } from '@/components/consumer/Cart'
import { useAddHarvestToCart } from '@/components/consumer/FreshHarvestsTable'
import { PRODUCE_BG, DEFAULT_PRODUCE_BG } from '@/components/produce/ProduceTile'
import { packPriceTag } from '@/lib/packPricing'
import { localizeName, localizeUnit } from '@/lib/localizeName'
import { harvestClock } from '@/lib/harvest'
import type { HarvestSlides, SlideListing } from '@/lib/harvestSlides'

// The photo slider at the top of the buyer home (2026-12-18). Replaces the text
// list of the "Fresh Harvests near you" box with the farmers' own photos, 4–5
// of them, sliding by themselves AND by finger. Which slides: src/lib/harvestSlides.ts.
//
// Sliding is the browser's own horizontal scroll with snap points, so a finger
// swipe is native-smooth on every phone; the timer only scrolls it for the buyer.
// A touch pauses the timer (the buyer is looking), and it resumes a few seconds
// after they let go. Buyers who asked their phone for less motion get no timer.

/** Time on each slide before it moves on by itself. */
export const AUTO_SLIDE_MS = 3500
/** After the buyer's finger leaves, wait this long before sliding again. */
export const RESUME_AFTER_TOUCH_MS = 4000

/** The welcome banner shown before the harvests (owner, 2026-12-21). The
 *  photo carries its own headline; the app adds what must stay true or be
 *  tappable: "Harvested today · town" only when a pick really is from today,
 *  and the Explore farmers button. */
export type SliderIntro = {
  image: string
  alt: string
  /** "Harvested today · Tadepalligudem" — null when nothing was picked today. */
  todayPill?: string | null
  /** Words drawn ON the picture by the app (so they follow the language
   *  switch), for a background with no text of its own. */
  headline?: string
  sub?: string
}

export default function HarvestSlider<T extends SlideListing>({ mode, slides, intro }: HarvestSlides<T> & { intro?: SliderIntro | null }) {
  const { lang, L } = useLang()
  const router = useRouter()
  const { cart, setQty } = useCart()
  const { adding, addHarvestToCart } = useAddHarvestToCart()

  const trackRef = useRef<HTMLDivElement | null>(null)
  const [active, setActive] = useState(0)
  const activeRef = useRef(0)
  const touching = useRef(false)
  const resumeAt = useRef(0)

  const goTo = useCallback((i: number) => {
    const track = trackRef.current
    const slide = track?.children[i] as HTMLElement | undefined
    if (!track || !slide) return
    // Centre the slide, so the neighbours peek in on both sides.
    track.scrollTo({ left: slide.offsetLeft - (track.clientWidth - slide.clientWidth) / 2, behavior: 'smooth' })
  }, [])

  // Which slide is in the middle, from the scroll position (finger or timer).
  const onScroll = () => {
    const track = trackRef.current
    if (!track) return
    const mid = track.scrollLeft + track.clientWidth / 2
    let best = 0
    let bestGap = Infinity
    Array.from(track.children).forEach((el, i) => {
      const s = el as HTMLElement
      const gap = Math.abs(s.offsetLeft + s.clientWidth / 2 - mid)
      if (gap < bestGap) { bestGap = gap; best = i }
    })
    if (best !== activeRef.current) {
      activeRef.current = best
      setActive(best)
    }
  }

  // Automatic sliding: next slide every AUTO_SLIDE_MS, back to the first after
  // the last. Skipped while touched, just after a touch, in a hidden tab, and
  // for reduced motion.
  // Every slide on the track: the banner (when there is one) and the harvests.
  const count = slides.length + (intro ? 1 : 0)
  useEffect(() => {
    if (count < 2) return
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => {
      if (touching.current || Date.now() < resumeAt.current) return
      if (document.visibilityState !== 'visible') return
      goTo((activeRef.current + 1) % count)
    }, AUTO_SLIDE_MS)
    return () => clearInterval(timer)
  }, [count, goTo])

  const hold = useCallback(() => { touching.current = true }, [])
  // Event handler only (touch / dot tap), never during render.
  const release = useCallback(() => {
    touching.current = false
    resumeAt.current = Date.now() + RESUME_AFTER_TOUCH_MS
  }, [])

  if (count === 0) return null

  // The box is named by its first slide. Stitch design (2026-12-21): serif
  // title with an italic second half, dots on the right.
  const HEAD = {
    fresh: { lead: L('Fresh harvests', 'మీ దగ్గర'), accent: L('near you', 'తాజా కోతలు') },
    near: { lead: L('Harvests', 'మీ దగ్గర'), accent: L('near you', 'కోతలు') },
    far: { lead: L('From farms', 'దూర ప్రాంత'), accent: L('far away', 'పొలాల నుండి') },
    most_bought: { lead: L('🔥 Most', '🔥 ఎక్కువ'), accent: L('bought', 'కొన్నవి') },
    more: { lead: L('From our', 'మా రైతుల'), accent: L('farmers', 'నుండి') },
  } as const
  // Only the banner (no harvests to show): named after the banner itself.
  const { lead, accent } = mode === 'none'
    ? { lead: L('Fresh from', 'మీ స్థానిక'), accent: L('local farmers', 'రైతుల నుండి') }
    : HEAD[mode]
  const title = `${lead} ${accent}`

  return (
    <section className="self-start" aria-roledescription="carousel" aria-label={title}>
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="gg-serif text-[18px] font-bold text-gg-primary leading-snug">
          {lead}{' '}
          {/* Most bought is highlighted (owner, 2026-12-21). */}
          <em className={`italic font-normal ${mode === 'most_bought' ? 'not-italic font-bold rounded-md bg-gg-warn-bg text-gg-on-warn-bg px-1.5' : ''}`}>{accent}</em>
        </h2>
        {/* Dots: where you are, and a tap target to jump. */}
        {count > 1 && (
          <div className="flex items-center gap-0.5 flex-shrink-0">
            {Array.from({ length: count }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => { release(); goTo(i) }}
                aria-label={L(`Show slide ${i + 1}`, `${i + 1}వ ఫోటో చూపు`)}
                aria-current={i === active}
                className="p-1"
              >
                <span className={`block h-1.5 rounded-full transition-all ${i === active ? 'w-4 bg-gg-primary' : 'w-1.5 bg-gg-line'}`} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        ref={trackRef}
        onScroll={onScroll}
        onTouchStart={hold}
        onTouchEnd={release}
        onTouchCancel={release}
        onPointerDown={hold}
        onPointerUp={release}
        onPointerCancel={release}
        className="relative flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {intro && (
          <div
            role="group"
            aria-roledescription="slide"
            aria-label={`1 / ${count}: ${intro.alt}`}
            className="relative shrink-0 w-full snap-center rounded-2xl overflow-hidden bg-white border border-gg-line flex flex-col"
          >
            <div className="relative w-full aspect-[5/2] bg-gg-sage">
              {/* Pinned right: the basket and fields stay in view, the plain
                  green on the left carries the words. */}
              <Image src={intro.image} alt={intro.alt} fill sizes="(max-width: 640px) 100vw, 360px" className="object-cover object-right" priority />
              {intro.headline ? (
                // Top-left: the basket sits low in the middle, so the words
                // stay above it in both languages.
                <div className="absolute top-0 left-0 w-[68%] flex flex-col gap-0.5 pl-[5%] pt-[4.5%] pr-1">
                  <p className="gg-serif text-[17px] font-bold leading-[1.15] text-gg-primary">{intro.headline}</p>
                  {intro.sub && <p className="text-[10.5px] font-medium text-gg-muted leading-snug">{intro.sub}</p>}
                  {intro.todayPill && (
                    <span className="self-start mt-1 rounded-full bg-gg-primary text-white text-[10px] font-semibold px-2 py-0.5">
                      {intro.todayPill}
                    </span>
                  )}
                </div>
              ) : intro.todayPill && (
                <span className="absolute left-[5%] bottom-[9%] rounded-full bg-gg-success-bg text-gg-on-success-bg text-[10px] font-semibold px-2 py-0.5">
                  {intro.todayPill}
                </span>
              )}
            </div>
            <div className="flex flex-1 items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-gg-primary truncate">{L('Meet your farmers', 'మీ రైతులను కలవండి')}</p>
                <p className="text-[12px] text-gg-muted truncate">{L('Who grows your food', 'మీ ఆహారం పండించేవారు')}</p>
              </div>
              <Link
                href="/consumer/farmers"
                className="flex-shrink-0 inline-flex items-center gap-1 rounded-full bg-gg-primary text-white text-[12px] font-semibold px-3 py-2 active:bg-gg-primary-2"
              >
                {L('Explore farmers', 'రైతులను చూడండి')} <span aria-hidden>→</span>
              </Link>
            </div>
          </div>
        )}

        {slides.map((s, j) => {
          const i = j + (intro ? 1 : 0)
          const name = localizeName(s.item.name, lang, s.item.translations)
          const inCart = s.harvestId ? cart[s.harvestId] : undefined
          const open = () => router.push(s.harvestId ? `/consumer/harvest/${s.harvestId}` : `/consumer/produce/${s.item.id}`)
          // Caption under the photo: what it is and its price, then who grew
          // it and when it was picked.
          const pack = packPriceTag(s.item as Parameters<typeof packPriceTag>[0])
          const price = pack
            ? `₹${pack.price}/${pack.pack}`
            : s.item.price_tier_1_price ? `₹${s.item.price_tier_1_price}/${localizeUnit(s.item.unit || 'kg', lang)}` : null
          const farmer = s.item.farmer
          const grower = [farmer?.name, farmer?.village].filter(Boolean).join(' · ')
          return (
            <div
              key={s.key}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${count}: ${name}`}
              onClick={open}
              className="relative shrink-0 w-full snap-center rounded-2xl overflow-hidden bg-white border border-gg-line cursor-pointer active:opacity-95"
            >
              <div
                className="relative w-full aspect-[5/2] bg-gray-100"
                style={s.image ? undefined : { background: PRODUCE_BG[s.item.emoji ?? ''] ?? DEFAULT_PRODUCE_BG }}
              >
                {s.image ? (
                  <Image src={s.image} alt={name} fill sizes="(max-width: 640px) 100vw, 360px" className="object-cover" priority={i === 0} />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center text-7xl" aria-hidden>
                    {s.item.emoji || '🌿'}
                  </span>
                )}
                {s.kind === 'most_bought' && (
                  <span className="absolute top-2 left-2 rounded-full bg-gg-warn-bg text-gg-on-warn-bg text-[11px] font-bold px-2 py-0.5 shadow-sm">
                    🔥 {L('Most bought', 'ఎక్కువ కొన్నవి')}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-gg-primary truncate">
                    {name}{price ? ` · ${price}` : ''}
                  </p>
                  {s.harvestedAt && (
                    <p className="text-[11px] font-semibold text-gg-success truncate">🕒 {harvestClock(s.harvestedAt, L)}</p>
                  )}
                  {grower && (
                    <p className="flex items-center gap-1.5 min-w-0 text-[12px] text-gg-muted">
                      <span className="truncate">{grower}</span>
                      {/* The farmer's page, without also opening the product. */}
                      {farmer?.slug && (
                        <Link
                          href={`/farmer/${farmer.slug}`}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={L('View profile', 'ప్రొఫైల్ చూడండి')}
                          className="flex-shrink-0 active:opacity-70"
                        >
                          <ViewProfilePill />
                        </Link>
                      )}
                    </p>
                  )}
                </div>

              {/* The cart button the box always had: + adds this pick; once in
                  the cart it becomes − qty +. A produce with no live pick opens
                  its page, where Add lives. Taps never also open the slide. */}
              <div className="flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                {inCart && s.harvestId ? (
                  <span className="inline-flex items-center gap-0.5 bg-gg-primary text-white rounded-full p-0.5">
                    <button
                      type="button"
                      onClick={() => setQty(s.harvestId!, (inCart.qty ?? 1) - 1)}
                      aria-label={L('Remove one', 'ఒకటి తీసివేయండి')}
                      className="w-8 h-8 rounded-full text-white text-lg font-bold leading-none active:bg-gg-primary-2"
                    >
                      −
                    </button>
                    <span className="min-w-[1.5rem] text-center text-[13px] font-semibold tabular-nums">{inCart.qty}</span>
                    <button
                      type="button"
                      onClick={() => setQty(s.harvestId!, (inCart.qty ?? 0) + 1)}
                      aria-label={L('Add one', 'ఒకటి జోడించండి')}
                      className="w-8 h-8 rounded-full text-white text-lg font-bold leading-none active:bg-gg-primary-2"
                    >
                      +
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (!s.harvest) { open(); return }
                      void addHarvestToCart({
                        id: s.harvest.id,
                        produce_listing_id: s.item.id,
                        harvested_at: s.harvest.harvested_at,
                        stock_qty: s.harvest.stock_qty,
                        shelf_life_days: s.harvest.shelf_life_days,
                      })
                    }}
                    disabled={!!(s.harvestId && adding[s.harvestId])}
                    aria-label={L('Add to cart', 'బుట్టలో వేయండి')}
                    className="w-9 h-9 rounded-full bg-gg-primary text-white text-xl font-bold leading-none flex items-center justify-center active:scale-95 disabled:opacity-60"
                  >
                    {s.harvestId && adding[s.harvestId] ? <span className="text-sm">…</span> : '+'}
                  </button>
                )}
              </div>
              </div>
            </div>
          )
        })}
      </div>

    </section>
  )
}
