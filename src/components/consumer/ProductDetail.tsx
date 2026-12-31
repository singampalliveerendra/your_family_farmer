'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import BackButton from '@/components/BackButton'
import LanguageToggle from '@/components/LanguageToggle'
import ViewProfilePill from '@/components/produce/ViewProfilePill'
import ShareButton, { type ShareInfo } from '@/components/consumer/ShareButton'
import { EditableQty } from '@/components/consumer/Cart'
import { CART_CARD, LeafIcon, StallIcon, TruckIcon } from '@/components/consumer/CartParts'
import { BOTTOM_NAV_OFFSET } from '@/lib/bottomNav'
import { harvestClock } from '@/lib/harvest'
import { linkHost, normalizeUrl } from '@/lib/links'
import { localizeName } from '@/lib/localizeName'
import { localizeText } from '@/lib/textTranslations'
import { categoryLabel, methodLabel } from '@/lib/produceLabels'
import { shownCategory } from '@/lib/produceCategory'
import type { deliveryNotes } from '@/lib/productDelivery'
import { useLang } from '@/lib/LanguageContext'
import ReportLink from '@/components/ReportLink'

/* The product page's look (owner's Stitch design, 2026-12-23), shared by
 * /consumer/produce/[id] and /consumer/harvest/[harvestId] so the two cannot
 * drift apart. Presentational: what is in stock, what goes in the cart and who
 * may see the page is decided in each page. A detail the seller has not filled
 * in is simply not drawn. */

type Tr = (en: string, te: string) => string

export type ProductViewItem = {
  name: string
  variety?: string | null
  method?: string | null
  category?: string | null
  description?: string | null
  how_we_grow?: string | null
  translations?: unknown
  video_url?: string | null
  brix?: number | null
  soil_ph?: number | null
  pesticide_result?: string | null
  availability_from?: string | null
  availability_to?: string | null
  harvest_frequency?: string | null
  harvest_frequency_count?: number | null
  rating_avg?: number | null
  review_count?: number | null
}

type ViewFarmer = { name: string; village: string; account_type?: string | null; photo_url?: string | null }

// A Postgres `date` (or full timestamp) → short readable date, e.g. "5 Jul 2026".
function fmtDate(d?: string | null): string {
  if (!d) return ''
  const dt = new Date(d.slice(0, 10) + 'T00:00:00')
  if (isNaN(dt.getTime())) return ''
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

// Harvesting cadence + count → "Twice a week", "3 times a day", etc.
function fmtFrequency(freq: string | null | undefined, count: number | null | undefined, L: Tr): string {
  if (!freq) return ''
  const period = freq === 'daily' ? L('day', 'రోజు') : L('week', 'వారం')
  const n = count && count > 0 ? count : null
  if (!n) return freq === 'daily' ? L('Daily', 'రోజువారీ') : L('Weekly', 'వారానికి')
  if (n === 1) return L('Once a', 'ఒకసారి') + ' ' + period
  if (n === 2) return L('Twice a', 'రెండుసార్లు') + ' ' + period
  return `${n} ${L('times a', 'సార్లు')} ${period}`
}

const isFuture = (at: string) => new Date(at).getTime() > Date.now()

// The photo is 320px (240px with none); the bar turns solid just before the text
// card reaches the buttons.
const PAST_PHOTO = 180

const ROUND = 'w-11 h-11 rounded-full bg-white/95 border border-gg-line text-gg-primary shadow-[0_1px_4px_rgba(18,48,0,0.08)] inline-flex items-center justify-center'

export function ProductLoading() {
  return (
    <main className="min-h-screen bg-gg-surface flex items-center justify-center">
      <div className="w-9 h-9 border-4 border-gg-primary border-t-transparent rounded-full animate-spin" />
    </main>
  )
}

export function ProductMissing() {
  const { L } = useLang()
  return (
    <main className="min-h-screen bg-gg-surface flex flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="w-16 h-16 rounded-full bg-gg-sage border border-gg-line text-gg-primary flex items-center justify-center [&>svg]:w-7 [&>svg]:h-7"><LeafIcon /></span>
      <p className="gg-serif text-[20px] font-semibold text-gg-primary leading-snug">{L('This harvest is no longer available.', 'ఈ కోత ఇప్పుడు అందుబాటులో లేదు.')}</p>
      <Link href="/consumer" className="min-h-[48px] px-6 rounded-2xl bg-gg-primary text-white text-[15px] font-semibold inline-flex items-center">{L('Back to browse', 'తిరిగి వెళ్ళండి')}</Link>
    </main>
  )
}

/** Long seller text: three lines, then "Read more". */
function LongText({ text }: { text: string }) {
  const { L } = useLang()
  const ref = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || open) return
    // Watched, not measured once: the web font arrives late and reflows it.
    const check = () => setLong(el.scrollHeight > el.clientHeight + 2)
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [text, open])
  return (
    <div>
      <p ref={ref} className={`text-[14px] text-gg-muted leading-relaxed whitespace-pre-line break-words ${open ? '' : 'line-clamp-3'}`}>{text}</p>
      {long && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-h-[40px] -mb-2 text-[13px] font-semibold text-gg-primary underline underline-offset-2">
          {open ? L('Read less', 'తక్కువ చూపించు') : L('Read more', 'ఇంకా చదవండి')}
        </button>
      )}
    </div>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={`${CART_CARD} p-4 space-y-2`}>
      <h2 className="gg-serif text-[17px] font-semibold text-gg-primary leading-tight">{title}</h2>
      {children}
    </section>
  )
}

function Gallery({ photos, name, onOpen }: { photos: string[]; name: string; onOpen: (i: number) => void }) {
  const { L } = useLang()
  const ref = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  if (!photos.length) {
    return (
      <div className="w-full h-60 flex items-center justify-center">
        <span className="w-16 h-16 rounded-full bg-white/80 border border-gg-line text-gg-primary flex items-center justify-center [&>svg]:w-8 [&>svg]:h-8"><LeafIcon /></span>
      </div>
    )
  }
  return (
    <>
      <div
        ref={ref}
        onScroll={() => { const el = ref.current; if (el) setActive(Math.round(el.scrollLeft / el.clientWidth)) }}
        className="flex w-full overflow-x-auto snap-x snap-mandatory scrollbar-hide"
      >
        {photos.map((url, i) => (
          <button
            key={url}
            type="button"
            onClick={() => onOpen(i)}
            className="relative snap-center shrink-0 w-full h-80 cursor-zoom-in"
            aria-label={L('Open photo to zoom', 'జూమ్ చేయడానికి ఫోటో తెరవండి')}
          >
            <Image src={url} alt={name} fill priority={i === 0} sizes="(max-width: 640px) 100vw, 512px" className="object-cover" />
          </button>
        ))}
      </div>
      <span aria-hidden className="absolute bottom-3 right-4 w-8 h-8 rounded-full bg-white/95 border border-gg-line text-gg-primary flex items-center justify-center pointer-events-none">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.8-4.800M10.5 8v5M8 10.500h5" /></svg>
      </span>
      {photos.length > 1 && (
        <div className="absolute bottom-6 left-0 right-0 flex justify-center gap-1.5 pointer-events-none drop-shadow">
          {photos.map((url, i) => (
            <span key={url} className={`h-1.5 rounded-full transition-all ${i === active ? 'w-4 bg-white' : 'w-1.5 bg-white/70'}`} />
          ))}
        </div>
      )}
    </>
  )
}

export type ProductBar = {
  canAdd: boolean
  adding: boolean
  /** Quantity in the cart, or null when it is not in there. */
  qty: number | null
  step: number
  max: number | null
  atMax: boolean
  message: string
  onAdd: () => void
  onQty: (n: number) => void
  onDec: () => void
  onInc: () => void
}

export default function ProductDetail({
  item, farmer, farmerHref, grower, photos, onOpenPhoto, share, price, tiers, tierUnit, unitLabel, stock, delivery, harvest, onReviews, bar,
}: {
  item: ProductViewItem
  farmer: ViewFarmer | null
  farmerHref: string
  /** Aggregator products only: the farmer who grew it. */
  grower: { name: string; village?: string | null } | null
  photos: string[]
  onOpenPhoto: (i: number) => void
  share: ShareInfo
  price: { price: string; per: string; perUnit: string | null } | null
  tiers: Array<{ label: string; price: number }>
  tierUnit: string
  unitLabel: string
  stock: { text: string; out: boolean } | null
  delivery: ReturnType<typeof deliveryNotes>
  harvest: { at: string; shelf: number | null } | null
  onReviews: () => void
  bar: ProductBar
}) {
  const { lang, L } = useLang()
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > PAST_PHOTO)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const name = localizeName(item.name, lang, item.translations)
  const isAggregator = farmer?.account_type === 'aggregator'
  const video = normalizeUrl(item.video_url)
  const category = categoryLabel(shownCategory(item), lang)
  const available = [fmtDate(item.availability_from), fmtDate(item.availability_to)].filter(Boolean).join(' – ')
  const expected = !!harvest && isFuture(harvest.at)

  const rows: Array<[string, ReactNode]> = []
  if (category) rows.push([L('Category', 'వర్గం'), category])
  if (harvest) {
    rows.push([
      expected ? L('Harvest expected', 'కోత అంచనా') : L('Harvested', 'కోత తేదీ, సమయం'),
      new Date(harvest.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
    ])
    // The plain shelf-life figure only: a running countdown read as an expiry
    // warning on produce that was still perfectly good.
    if (harvest.shelf != null) rows.push([L('Shelf life', 'నిల్వ కాలం'), `${harvest.shelf} ${L('days', 'రోజులు')}`])
  }
  if (item.harvest_frequency) rows.push([L('Harvesting', 'కోత'), fmtFrequency(item.harvest_frequency, item.harvest_frequency_count, L)])
  if (available) rows.push([L('Available', 'అందుబాటు'), available])
  if (item.soil_ph != null) rows.push([L('Soil pH', 'నేల pH'), item.soil_ph])
  if (item.brix != null) rows.push([L('Sweetness (Brix)', 'తీపి (Brix)'), item.brix])
  if (item.pesticide_result) rows.push([L('Pesticide test', 'పురుగుమందు పరీక్ష'), item.pesticide_result])

  return (
    <>
      {/* Back, language and share float over the photo; past it they sit on a
          plain bar with the product's name, so they never cover the text. */}
      <div className="sticky top-0 z-40 h-0">
        <div className={`max-w-lg mx-auto px-4 pt-3 pb-3 flex items-center justify-between gap-3 border-b transition-colors ${scrolled ? 'bg-gg-surface border-gg-line' : 'border-transparent'}`}>
          <BackButton fallback="/consumer" round className={ROUND} />
          {scrolled && <p aria-hidden className="gg-serif flex-1 min-w-0 truncate text-[17px] font-semibold text-gg-primary">{name}</p>}
          <div className="flex items-center gap-2">
            <div className="rounded-full shadow-[0_1px_4px_rgba(18,48,0,0.08)] bg-white [&_button]:min-h-[36px]"><LanguageToggle variant="light" /></div>
            <ShareButton variant="round" className={ROUND} info={share} />
          </div>
        </div>
      </div>

      {/* Centered column so the page stays structured on desktop, not full-bleed */}
      <div className="max-w-lg mx-auto">
        <section aria-label={L('Photos', 'ఫోటోలు')} className="relative bg-gg-sage border-b border-gg-line overflow-hidden">
          <Gallery photos={photos} name={name} onOpen={onOpenPhoto} />
          <span className="absolute bottom-3 left-4 px-3 py-1 rounded-full bg-gg-sage border border-gg-line text-gg-primary text-[12px] font-semibold pointer-events-none">
            {methodLabel(item.method?.toLowerCase() ?? 'natural', lang)}
          </span>
        </section>

        <div className="px-4 pt-4 space-y-4">
          <section className={`${CART_CARD} p-4 space-y-3`}>
            <div>
              <h1 className="gg-serif text-[26px] font-bold text-gg-primary leading-tight break-words">{name}</h1>
              {item.variety && <p className="text-[14px] text-gg-muted mt-0.5">{localizeName(item.variety, lang, item.translations, 'variety')}</p>}
            </div>

            {/* The price the farmer receives. The platform fee is shown
                separately at checkout. */}
            <div>
              <p className="text-[12px] text-gg-muted">{L('Farmer price', 'రైతు ధర')}</p>
              <p className="flex items-baseline gap-x-2.5 flex-wrap text-gg-primary tabular-nums">
                <span className="text-[22px] font-bold">{price ? `${price.price} / ${price.per}` : '—'}</span>
                {/* Sold by the half kilo: the kilo price stays next to it. */}
                {price?.perUnit && <span className="text-[13px] text-gg-muted">{price.perUnit}</span>}
              </p>
            </div>

            {(harvest || (stock && !stock.out)) && (
              <p className="flex items-center gap-x-2 gap-y-1 flex-wrap text-[13px] text-gg-muted">
                {harvest && (
                  <span className="inline-flex items-center gap-1.5">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="8.5" /><path d="M12 7.500V12l3 2" /></svg>
                    {harvestClock(harvest.at, L)}
                  </span>
                )}
                {harvest && stock && !stock.out && <span aria-hidden>·</span>}
                {stock && !stock.out && <span className="font-semibold text-gg-primary">{stock.text}</span>}
              </p>
            )}
            {stock?.out && (
              <p className="inline-flex items-start gap-1.5 px-3 py-1.5 rounded-xl bg-gg-warn-bg text-gg-on-warn-bg text-[13px] font-semibold leading-snug">
                <svg className="flex-shrink-0 mt-px" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="4" y="5.5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></svg>
                {stock.text}
              </p>
            )}

            {(item.review_count ?? 0) > 0 && item.rating_avg != null && (
              <button type="button" onClick={onReviews} className="min-h-[40px] flex items-center gap-2 text-[13px] active:opacity-70">
                <span className="px-2 py-0.5 rounded-lg bg-gg-sage text-gg-primary font-semibold">{item.rating_avg.toFixed(1)} ★</span>
                <span className="text-gg-muted underline underline-offset-2">
                  {item.review_count} {item.review_count === 1 ? L('review', 'సమీక్ష') : L('reviews', 'సమీక్షలు')}
                </span>
              </button>
            )}

            {delivery.length > 0 && (
              <div className="pt-3 border-t border-gg-line/60 space-y-2">
                {delivery.map((d) => (
                  <p key={d.key} className="flex items-start gap-2.5 text-[13px] text-gg-primary leading-snug">
                    <span className="flex-shrink-0">{d.key === 'pickup' ? <StallIcon /> : <TruckIcon />}</span>
                    {d.text}
                  </p>
                ))}
              </div>
            )}
          </section>

          {tiers.length > 1 && (
            <Card title={L('Buy more, save more', 'ఎక్కువ కొంటే తక్కువ ధర')}>
              <div className="grid grid-cols-3 gap-2">
                {tiers.map((t) => (
                  <div key={t.label} className="bg-gg-sage rounded-xl px-2.5 py-2">
                    <p className="text-[12px] text-gg-muted leading-snug">{t.label}</p>
                    <p className="text-[14px] font-bold text-gg-primary tabular-nums">₹{t.price}<span className="text-[12px] font-normal text-gg-muted">/{tierUnit}</span></p>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {farmer && (
            <Link href={farmerHref} className={`${CART_CARD} p-4 block active:bg-gg-surface-low`}>
              <span className="flex items-center gap-3">
                <span className="w-12 h-12 rounded-full bg-gg-sage border border-gg-line text-gg-primary flex items-center justify-center flex-shrink-0 overflow-hidden [&>svg]:w-[22px] [&>svg]:h-[22px]">
                  {farmer.photo_url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={farmer.photo_url} alt="" loading="lazy" className="w-full h-full object-cover" />
                    : isAggregator ? <StallIcon /> : <LeafIcon />}
                </span>
                <span className="flex-1 min-w-0">
                  {/* An aggregator's product names both who sells it and who grew it. */}
                  {isAggregator && <span className="block text-[12px] text-gg-muted">{L('Sold by', 'అమ్మేవారు')}</span>}
                  <span className="gg-serif block text-[16px] font-semibold text-gg-primary leading-snug break-words">{farmer.name}</span>
                  {/* The pill shares the village's row, so a long name gets the
                      full width and is not cut mid-word. */}
                  <span className="flex items-center justify-between gap-2 flex-wrap mt-0.5">
                    <span className="text-[13px] text-gg-muted leading-snug">{farmer.village}</span>
                    <ViewProfilePill size="md" />
                  </span>
                </span>
              </span>
              {isAggregator && grower && (
                <span className="flex items-center gap-3 mt-3 pt-3 border-t border-gg-line/60">
                  <span className="w-12 flex justify-center text-gg-primary flex-shrink-0 [&>svg]:w-5 [&>svg]:h-5"><LeafIcon /></span>
                  <span className="min-w-0">
                    <span className="block text-[12px] text-gg-muted">{L('Grown by', 'పండించినవారు')}</span>
                    <span className="block text-[14px] font-semibold text-gg-primary leading-snug break-words">
                      {grower.name}{grower.village && <span className="font-normal text-gg-muted">, {grower.village}</span>}
                    </span>
                  </span>
                </span>
              )}
            </Link>
          )}

          {item.description && (
            <Card title={L('About this product', 'ఈ ఉత్పత్తి గురించి')}>
              <LongText text={localizeText(item.description, lang, item.translations, 'description')} />
            </Card>
          )}

          {rows.length > 0 && (
            <Card title={L('Details', 'వివరాలు')}>
              <dl className="divide-y divide-gg-line/40">
                {rows.map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-4 py-2 text-[14px]">
                    <dt className="text-gg-muted">{label}</dt>
                    <dd className="font-medium text-gg-primary text-right break-words min-w-0">{value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          )}

          {(item.how_we_grow || video) && (
            <Card title={item.how_we_grow ? L('How we grow', 'మేము ఎలా పండిస్తాము') : L('Video', 'వీడియో')}>
              {item.how_we_grow && <LongText text={localizeText(item.how_we_grow, lang, item.translations, 'how_we_grow')} />}
              {/* normalizeUrl both adds the missing scheme and rejects anything
                  that isn't http(s), so a pasted javascript: string can never
                  become a live link on this page. */}
              {video && (
                <a href={video} target="_blank" rel="noopener noreferrer" className="min-h-[48px] px-3 rounded-xl bg-gg-sage flex items-center gap-3 text-[14px] font-semibold text-gg-primary active:opacity-80">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M10 8.500v7l5.5-3.500z" fill="currentColor" /></svg>
                  {L('Watch video', 'వీడియో చూడండి')}
                  {linkHost(item.video_url) && <span className="ml-auto text-[12px] font-normal text-gg-muted truncate">{linkHost(item.video_url)}</span>}
                </a>
              )}
            </Card>
          )}

          <div className="text-center"><ReportLink type="product" id={share.id} /></div>
        </div>
      </div>

      {/* Sticky add-to-cart bar, stacked on the bottom menu. The extra bottom
          padding is room for the menu's raised cart button, which pokes up
          into this bar. */}
      <div className="fixed left-0 right-0 z-30 bg-white border-t border-gg-line shadow-[0_-2px_8px_rgba(18,48,0,0.06)] px-4 pt-3 pb-8 max-w-lg mx-auto" style={{ bottom: BOTTOM_NAV_OFFSET }}>
        {bar.message && <p role="status" className="text-[12px] font-semibold text-gg-on-warn-bg bg-gg-warn-bg rounded-xl px-3 py-1.5 text-center mb-2">{bar.message}</p>}
        <div className="flex items-center gap-4">
          {price && (
            <p className="flex-shrink-0 max-w-[45%] text-[17px] font-bold text-gg-primary leading-tight tabular-nums">
              {price.price} <span className="text-[13px] font-medium text-gg-muted">/ {price.per}</span>
            </p>
          )}
          {!bar.canAdd ? (
            <Link href={farmerHref} className="flex-1 h-12 rounded-2xl bg-gg-primary text-white text-[15px] font-semibold flex items-center justify-center">
              {L('View farmer', 'రైతును చూడండి')}
            </Link>
          ) : bar.qty == null ? (
            <button type="button" onClick={bar.onAdd} disabled={bar.adding} className="flex-1 h-12 rounded-2xl bg-gg-primary text-white text-[15px] font-semibold active:opacity-90 disabled:opacity-60">
              {bar.adding ? L('Checking…', 'తనిఖీ…') : L('Add to cart', 'కార్ట్‌లో చేర్చు')}
            </button>
          ) : (
            <div className="flex-1 h-12 px-1 rounded-2xl bg-gg-sage border border-gg-line flex items-center justify-between text-gg-primary">
              <button type="button" onClick={bar.onDec} aria-label={L('Decrease', 'తగ్గించు')} className="w-11 h-10 rounded-xl bg-white border border-gg-line text-[20px] font-semibold active:bg-gg-surface-low">−</button>
              <EditableQty qty={bar.qty} step={bar.step} unit={unitLabel} max={bar.max} onChange={bar.onQty} inputClassName="font-bold text-gg-primary text-[16px]" unitClassName="font-bold text-gg-primary" />
              <button type="button" onClick={bar.onInc} disabled={bar.atMax} aria-label={L('Increase', 'పెంచు')} className={`w-11 h-10 rounded-xl text-[20px] font-semibold ${bar.atMax ? 'bg-gg-surface-mid text-gg-muted/50' : 'bg-gg-primary text-white active:opacity-90'}`}>+</button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
