'use client'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLang } from '@/lib/LanguageContext'
import { localizeName } from '@/lib/localizeName'
import { harvestRelTime } from '@/lib/harvest'
import { useCart } from '@/components/consumer/Cart'
import { useAddHarvestToCart } from '@/components/consumer/FreshHarvestsTable'
import { PRODUCE_BG, DEFAULT_PRODUCE_BG } from '@/components/produce/ProduceTile'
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

export default function HarvestSlider<T extends SlideListing>({ mode, slides }: HarvestSlides<T>) {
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
  useEffect(() => {
    if (slides.length < 2) return
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => {
      if (touching.current || Date.now() < resumeAt.current) return
      if (document.visibilityState !== 'visible') return
      goTo((activeRef.current + 1) % slides.length)
    }, AUTO_SLIDE_MS)
    return () => clearInterval(timer)
  }, [slides.length, goTo])

  const hold = () => { touching.current = true }
  const release = () => {
    touching.current = false
    resumeAt.current = Date.now() + RESUME_AFTER_TOUCH_MS
  }

  if (mode === 'none' || slides.length === 0) return null

  // The box is named by its first slide; each slide carries its own label,
  // since the slider is filled up with the next kind when one runs short.
  const HEAD = {
    fresh: { icon: '🌾', title: L('Fresh Harvests near you', 'మీ దగ్గర తాజా కోతలు'), hint: L('Today & yesterday', 'ఈరోజు & నిన్న') },
    most_bought: { icon: '🔥', title: L('Most Bought', 'ఎక్కువ కొన్నవి'), hint: L('Buyers’ favourites', 'కొనుగోలుదారుల ఇష్టం') },
    more: { icon: '🌿', title: L('From our farmers', 'మా రైతుల నుండి'), hint: L('Delivers to you', 'మీకు అందుతుంది') },
  } as const
  const LABEL = {
    fresh: L('🌾 Fresh', '🌾 తాజా'),
    most_bought: L('🔥 Most bought', '🔥 ఎక్కువ కొన్నవి'),
    more: L('🌿 From our farmers', '🌿 మా రైతుల నుండి'),
  } as const
  const { icon, title, hint } = HEAD[mode]

  return (
    <section className="bg-white rounded-2xl shadow-xl overflow-hidden self-start" aria-roledescription="carousel" aria-label={title}>
      <div className="px-4 pt-4 pb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-base font-extrabold text-gray-900">
          <span aria-hidden>{icon}</span> {title}
        </h2>
        <span className="text-xs text-gray-500 whitespace-nowrap">{hint}</span>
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
        className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth px-[7.5%] pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => {
          const name = localizeName(s.item.name, lang, s.item.translations)
          const unit = s.item.unit || 'kg'
          const price = Number(s.item.price_tier_1_price) || 0
          const inCart = s.harvestId ? cart[s.harvestId] : undefined
          const open = () => router.push(s.harvestId ? `/consumer/harvest/${s.harvestId}` : `/consumer/produce/${s.item.id}`)
          const where = [s.item.farmer?.name, s.item.farmer?.village].filter(Boolean).join(', ')
          return (
            <div
              key={s.key}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${slides.length}: ${name}`}
              onClick={open}
              className="relative shrink-0 w-[85%] h-48 snap-center rounded-2xl overflow-hidden cursor-pointer active:opacity-95"
              style={s.image ? undefined : { background: PRODUCE_BG[s.item.emoji ?? ''] ?? DEFAULT_PRODUCE_BG }}
            >
              {s.image ? (
                <Image src={s.image} alt={name} fill sizes="(max-width: 640px) 85vw, 360px" className="object-cover" priority={i === 0} />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center text-7xl pb-10" aria-hidden>
                  {s.item.emoji || '🌿'}
                </span>
              )}

              <span className="absolute left-3 top-3 text-xs font-bold text-gray-900 bg-white/90 rounded-full px-2.5 py-1 shadow">
                {LABEL[s.kind]}
              </span>

              {/* Name, price and grower over a dark fade, readable on any photo. */}
              <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent pt-10 pb-3 pl-3 text-white ${inCart ? 'pr-[8.5rem]' : 'pr-16'}`}>
                <p className="text-lg font-extrabold leading-tight truncate">{name}</p>
                <p className="text-base font-bold leading-tight">
                  {price > 0 ? <>₹{price}<span className="text-sm font-semibold opacity-90">/{unit}</span></> : null}
                  {s.kind === 'fresh' && s.harvestedAt ? <span className="text-sm font-semibold opacity-90"> · ⏱ {harvestRelTime(s.harvestedAt, L)}</span> : null}
                </p>
                {where && <p className="text-xs opacity-90 truncate">🧑‍🌾 {where}</p>}
              </div>

              {/* The cart button the box always had: + adds this pick; once in
                  the cart it becomes − qty +. A produce with no live pick opens
                  its page, where Add lives. Taps never also open the slide. */}
              <div className="absolute right-3 bottom-3" onClick={(e) => e.stopPropagation()}>
                {inCart && s.harvestId ? (
                  <span className="inline-flex items-center gap-1 bg-white rounded-full px-1 py-1 shadow-lg">
                    <button
                      type="button"
                      onClick={() => setQty(s.harvestId!, (inCart.qty ?? 1) - 1)}
                      aria-label={L('Remove one', 'ఒకటి తీసివేయండి')}
                      className="w-9 h-9 rounded-full bg-green-50 text-green-800 text-xl font-bold leading-none active:scale-95"
                    >
                      −
                    </button>
                    <span className="min-w-[2rem] text-center text-sm font-extrabold text-gray-900">{inCart.qty}</span>
                    <button
                      type="button"
                      onClick={() => setQty(s.harvestId!, (inCart.qty ?? 0) + 1)}
                      aria-label={L('Add one', 'ఒకటి జోడించండి')}
                      className="w-9 h-9 rounded-full bg-green-700 text-white text-xl font-bold leading-none active:scale-95"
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
                    className="w-12 h-12 rounded-full bg-white text-green-700 text-3xl font-bold leading-none shadow-lg flex items-center justify-center active:scale-95 disabled:opacity-60"
                  >
                    {s.harvestId && adding[s.harvestId] ? <span className="text-sm">…</span> : '+'}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Dots: where you are, and a tap target to jump. */}
      {slides.length > 1 && (
        <div className="flex justify-center gap-1.5 py-3">
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              onClick={() => { release(); goTo(i) }}
              aria-label={L(`Show slide ${i + 1}`, `${i + 1}వ ఫోటో చూపు`)}
              aria-current={i === active}
              className="p-1"
            >
              <span className={`block h-2 rounded-full transition-all ${i === active ? 'w-5 bg-green-700' : 'w-2 bg-gray-300'}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
