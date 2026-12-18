'use client'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLang } from '@/lib/LanguageContext'
import { localizeName } from '@/lib/localizeName'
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

  // The box is named by its first slide.
  const HEAD = {
    fresh: { icon: '🌾', title: L('Fresh Harvests near you', 'మీ దగ్గర తాజా కోతలు'), hint: L('Today & yesterday', 'ఈరోజు & నిన్న') },
    most_bought: { icon: '🔥', title: L('Most Bought', 'ఎక్కువ కొన్నవి'), hint: L('Buyers’ favourites', 'కొనుగోలుదారుల ఇష్టం') },
    more: { icon: '🌿', title: L('From our farmers', 'మా రైతుల నుండి'), hint: L('Delivers to you', 'మీకు అందుతుంది') },
  } as const
  const { icon, title } = HEAD[mode]

  return (
    <section className="self-start" aria-roledescription="carousel" aria-label={title}>
      <h2 className="inline-block mx-1 mb-2 px-3 py-1 rounded-full bg-white shadow-sm text-sm font-extrabold text-gray-900">
        <span aria-hidden>{icon}</span> {title}
      </h2>

      <div
        ref={trackRef}
        onScroll={onScroll}
        onTouchStart={hold}
        onTouchEnd={release}
        onTouchCancel={release}
        onPointerDown={hold}
        onPointerUp={release}
        onPointerCancel={release}
        className="relative flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth px-[7.5%] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => {
          const name = localizeName(s.item.name, lang, s.item.translations)
          const inCart = s.harvestId ? cart[s.harvestId] : undefined
          const open = () => router.push(s.harvestId ? `/consumer/harvest/${s.harvestId}` : `/consumer/produce/${s.item.id}`)
          return (
            <div
              key={s.key}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${slides.length}: ${name}`}
              onClick={open}
              className="relative shrink-0 w-[85%] aspect-[16/9] snap-center rounded-2xl overflow-hidden bg-gray-100 cursor-pointer active:opacity-95"
              style={s.image ? undefined : { background: PRODUCE_BG[s.item.emoji ?? ''] ?? DEFAULT_PRODUCE_BG }}
            >
              {s.image ? (
                <Image src={s.image} alt={name} fill sizes="(max-width: 640px) 85vw, 360px" className="object-cover" priority={i === 0} />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center text-7xl" aria-hidden>
                  {s.item.emoji || '🌿'}
                </span>
              )}

              {/* Minimal (owner, 2026-12-18): only the farmer's photo. The
                  name is read aloud (aria-label); tap opens the details. */}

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
                    className="w-10 h-10 rounded-full bg-white/95 text-green-700 text-2xl font-bold leading-none shadow-md flex items-center justify-center active:scale-95 disabled:opacity-60"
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
        <div className="flex justify-center gap-1 pt-2">
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              onClick={() => { release(); goTo(i) }}
              aria-label={L(`Show slide ${i + 1}`, `${i + 1}వ ఫోటో చూపు`)}
              aria-current={i === active}
              className="p-1"
            >
              <span className={`block w-1.5 h-1.5 rounded-full transition-colors ${i === active ? 'bg-green-600' : 'bg-gray-300'}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
