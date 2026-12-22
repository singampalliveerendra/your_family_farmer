'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useRef, useState, type ReactNode } from 'react'
import { useLang } from '@/lib/LanguageContext'
import ViewProfilePill from '@/components/produce/ViewProfilePill'

/* One product tile in a 2-column grid — the look of the consumer home grid,
 * shared with the aggregators' bulk market (2026-11-05: "the bulk market should
 * look and work like the consumer product dashboard — reuse the components").
 * Presentational only: every page decides what goes in it (retail price and a
 * cart button for households; wholesale price, minimum and an Order button for
 * aggregators). The markup is the consumer card's, moved here unchanged, so the
 * consumer grid looks exactly as before. */

// Method badge over the photo (Stitch design, 2026-12-21): a soft tinted pill
// with a leaf, readable over any photo without shouting.
export const METHOD_PILL: Record<string, string> = {
  natural:      'bg-gg-success-bg text-gg-on-success-bg',
  organic:      'bg-sky-100 text-sky-900',
  low_chemical: 'bg-gg-warn-bg text-gg-on-warn-bg',
  chemical:     'bg-red-100 text-red-900',
}
export const DEFAULT_METHOD_PILL = METHOD_PILL.natural

// Image-area background tint by produce type, used only for the emoji
// fallback (no photo). Fruits=yellow, vegetables=pink, leafy greens=green.
export const PRODUCE_BG: Record<string, string> = {
  '🍌': '#fff8e1', '🥭': '#fff8e1', '🍓': '#fff8e1', '🥥': '#fff8e1', '🍇': '#fff8e1', '🍋': '#fff8e1', // fruits
  '🍅': '#fce4ec', '🍆': '#fce4ec', '🫑': '#fce4ec', '🥕': '#fce4ec', '🌽': '#fce4ec', '🧅': '#fce4ec', '🧄': '#fce4ec', // vegetables
  '🥬': '#e8f5e9', '🥦': '#e8f5e9', '🌿': '#e8f5e9', '🫒': '#e8f5e9', // leafy greens
}
export const DEFAULT_PRODUCE_BG = '#f5f5f5'

/** The grid both pages use: two columns. Cards in one row match height; rows
 *  are no longer forced to the tallest card in the whole grid, which left big
 *  empty gaps above the Add button (minimal redesign, 2026-12-21). */
export const PRODUCE_GRID_CLASS = 'grid grid-cols-2 gap-2.5'

const CHIP_TONE = {
  green: 'text-gg-on-success-bg bg-gg-success-bg',
  amber: 'text-gg-on-warn-bg bg-gg-warn-bg',
  gray: 'text-gg-muted bg-gg-surface-mid',
  blue: 'text-[#27486a] bg-[#e5ecf3]',
} as const
export type TileChip = { key: string; icon: string; text: string; tone: keyof typeof CHIP_TONE }

export type ProduceTileProps = {
  href: string
  name: string
  variety?: string | null
  /** "from Ramesh, Kovvur" — the grower behind an aggregator's produce. */
  growerLine?: string | null
  images: string[]
  emoji: string
  /** The method badge over the photo; null hides it. */
  method?: { className: string; label: string } | null
  priority?: boolean
  /** Top-right over the photo (the consumer card's Share button). */
  topRight?: ReactNode
  /** "Harvested 2 hours ago" — the green clock line under the name. */
  fresh?: string | null
  chips?: TileChip[]
  seller?: { icon?: string; text: string; href?: string; linkText?: string } | null
  /** Extra lines under the seller (distance, rating …). */
  meta?: ReactNode
  price: { main: string; unit: string }
  /** A short line right under the price (the bulk minimum, for instance). */
  priceNote?: ReactNode
  badge?: { text: string; tone: 'amber' | 'gray' } | null
  message?: string | null
  cta: ReactNode
  /** Rendered after the card body (modals that belong to this card). */
  children?: ReactNode
  /** Marks the tile so the home feed can return to it after Back
   *  (src/lib/feedRestore.ts). */
  anchorKey?: string
}

export default function ProduceTile(p: ProduceTileProps) {
  // Swipe gallery — activeImg tracks which slide is centred, for the dots.
  const [activeImg, setActiveImg] = useState(0)
  const galleryRef = useRef<HTMLDivElement>(null)
  const onGalleryScroll = () => {
    const el = galleryRef.current
    if (!el) return
    setActiveImg(Math.round(el.scrollLeft / el.clientWidth))
  }
  const chips = p.chips ?? []

  return (
    <div data-feed-key={p.anchorKey} className="bg-white rounded-2xl border border-gg-line overflow-hidden flex flex-col h-full">
      {/* Image — fixed 160px. Multiple photos become a swipe gallery; method
          badge top-left, share top-right, dots bottom-centre. */}
      <div className="relative h-40 w-full flex-shrink-0">
        {p.images.length ? (
          <div
            ref={galleryRef}
            onScroll={onGalleryScroll}
            className="flex h-full w-full overflow-x-auto snap-x snap-mandatory scrollbar-hide"
          >
            {p.images.map((url, gi) => (
              <Link
                key={url}
                href={p.href}
                className="relative snap-center shrink-0 w-full h-40 block"
              >
                {/* The first row's covers load eagerly (above the fold); every
                    other photo stays lazy. */}
                <Image src={url} alt={p.name} fill sizes="(max-width: 640px) 50vw, 400px" className="object-cover" priority={p.priority && gi === 0} />
              </Link>
            ))}
          </div>
        ) : (
          <Link
            href={p.href}
            className="w-full h-full flex items-center justify-center"
            style={{ backgroundColor: PRODUCE_BG[p.emoji] ?? DEFAULT_PRODUCE_BG }}
          >
            <span className="text-5xl">{p.emoji}</span>
          </Link>
        )}
        {p.method && (
          <span
            className={`absolute top-2 left-2 ${p.method.className} inline-flex items-center gap-0.5 text-[10px] font-semibold rounded-full pl-1.5 pr-2 py-0.5`}
          >
            <LeafIcon />
            {p.method.label}
          </span>
        )}
        {p.topRight && <div className="absolute top-2 right-2">{p.topRight}</div>}
        {p.images.length > 1 && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-white/90 rounded-full px-2 py-1 pointer-events-none">
            {p.images.map((_, i) => (
              <span
                key={i}
                className={`w-1.5 h-1.5 rounded-full transition-colors ${
                  i === activeImg ? 'bg-gg-primary' : 'bg-gg-line'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Content */}
      <div className="p-3 flex flex-col flex-1 min-w-0">
        {/* Name + variety — single line each, ellipsis on overflow. The grower
            gets its own line: "Tomatoes — from Ramesh, Kovvur" would truncate
            to "Tomatoes — from…" in a 390px column. */}
        <Link href={p.href} className="block min-w-0">
          <h3 className="font-bold text-[15px] leading-[1.25] text-gg-primary truncate">
            {p.name}
          </h3>
          {p.variety && (
            <p className="text-[12px] text-gg-muted truncate">{p.variety}</p>
          )}
          {p.growerLine && (
            <p className="text-[12px] font-semibold text-gg-success truncate mt-0.5">
              {p.growerLine}
            </p>
          )}
        </Link>

        {p.fresh && (
          <p className="flex items-start gap-1 mt-1 text-[11px] font-semibold leading-snug text-gg-success">
            <ClockIcon />
            <span>{p.fresh}</span>
          </p>
        )}

        {/* Seller + village, then a small "View profile" (owner, 2026-12-21).
            Both open the profile; the link sits on its own line so the name
            is never squeezed out in a 2-column grid. */}
        {p.seller && (
          <div className="mt-1 min-w-0">
            {p.seller.href ? (
              <Link href={p.seller.href} className="block truncate text-[12px] font-medium text-gray-900 active:opacity-70">
                {p.seller.icon ? `${p.seller.icon} ` : ''}{p.seller.text}
              </Link>
            ) : (
              <p className="truncate text-[12px] font-medium text-gray-900">
                {p.seller.icon ? `${p.seller.icon} ` : ''}{p.seller.text}
              </p>
            )}
            {p.seller.href && p.seller.linkText && (
              <Link href={p.seller.href} aria-label={p.seller.linkText} className="inline-block mt-1 active:opacity-70">
                <ViewProfilePill />
              </Link>
            )}
          </div>
        )}

        {p.meta}

        {chips.length > 0 && (
          <div className="flex items-center gap-1 mt-1.5 flex-wrap">
            {chips.map((c) => (
              // Wraps instead of cutting off. Soft corners so a two-line chip
              // still looks tidy.
              <span key={c.key} className={`inline-flex max-w-full items-start gap-1 text-[11px] font-semibold leading-snug ${CHIP_TONE[c.tone]} rounded-lg px-2 py-0.5`}>
                {c.icon && <span aria-hidden className="flex-shrink-0">{c.icon}</span>}
                <span>{c.text}</span>
              </span>
            ))}
          </div>
        )}

        {/* Footer — price and stock over a thin rule, then the button,
            pinned to the bottom of the card. */}
        <div className="mt-auto pt-2.5">
          <div className="border-t border-gg-line pt-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-1.5 min-w-0">
              <span className="font-bold text-[17px] text-gg-primary tabular-nums whitespace-nowrap">
                {p.price.main}
                <span className="text-[12px] font-medium text-gg-muted">/{p.price.unit}</span>
              </span>
              {p.badge?.tone === 'gray' && (
                <span className="text-[11px] text-gg-muted tabular-nums whitespace-nowrap">{p.badge.text}</span>
              )}
            </div>
            {p.priceNote}
            {p.badge?.tone === 'amber' && (
              <span className="inline-block mt-1 text-[11px] font-semibold rounded-full px-2 py-0.5 bg-gg-warn-bg text-gg-on-warn-bg">
                {p.badge.text}
              </span>
            )}
            {p.message && (
              <p className="text-[11px] text-gg-on-warn-bg bg-gg-warn-bg rounded-lg px-2 py-1 leading-snug text-center mt-1.5">
                {p.message}
              </p>
            )}
          </div>
          <div className="pt-2">
            {p.cta}
          </div>
        </div>
      </div>

      {p.children}
    </div>
  )
}

function LeafIcon() {
  return (
    <svg aria-hidden width="11" height="11" viewBox="0 0 24 24" fill="currentColor" className="flex-shrink-0">
      <path d="M20 4C11 4 5 8.5 5 15.5c0 1.6.4 3 1.1 4.2C8.2 13.8 12.5 10.5 17 9c-4.2 2.4-7.6 6-9.4 11 1.2.6 2.6 1 4.1 1C18.5 21 21 14 20 4Z" />
    </svg>
  )
}

function ClockIcon() {
  return (
    <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="flex-shrink-0 mt-[2px]">
      <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
    </svg>
  )
}

export function SearchIcon({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35" strokeLinecap="round"/>
    </svg>
  )
}

/** The search box above both grids. With `onSearch` (the buyer home) it gets a
 *  search button, also on the phone's keyboard, and a ✕ that clears it. */
export function ProduceSearchBox({ value, onChange, placeholder, onSearch }: { value: string; onChange: (v: string) => void; placeholder: string; onSearch?: (v: string) => void }) {
  const { L } = useLang()
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <form role="search" className="relative" onSubmit={(e) => { e.preventDefault(); onSearch?.(value) }}>
      {!onSearch && <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gg-muted" />}
      <input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full py-2.5 border border-gg-line bg-white rounded-full text-[15px] text-gray-900 placeholder:text-gg-muted focus:border-gg-primary focus:outline-none ${onSearch ? 'pl-4 pr-20 [&::-webkit-search-cancel-button]:hidden' : 'pl-10 pr-4'}`}
      />
      {onSearch && (
        <div className="absolute right-1 inset-y-0 flex items-center">
          {value && (
            <button
              type="button"
              onClick={() => { onChange(''); inputRef.current?.focus() }}
              aria-label={L('Clear search', 'వెతుకులాట తీసివేయండి')}
              className="w-9 h-9 rounded-full text-gg-muted text-base leading-none active:text-gg-primary"
            >
              ✕
            </button>
          )}
          <button
            type="submit"
            aria-label={L('Search', 'వెతకండి')}
            className="w-9 h-9 rounded-full bg-gg-primary text-white flex items-center justify-center active:scale-95"
          >
            <SearchIcon size={16} />
          </button>
        </div>
      )}
    </form>
  )
}

/** The scrolling row of small chips (categories; the bulk market adds seller /
 *  state). Small on purpose — one line, never the main thing on screen. A chip
 *  may carry a tiny round photo (`img`). */
export function ProduceChipRow({ chips, glass = false }: { chips: { key: string; label: string; img?: string; on: boolean; onClick: () => void }[]; glass?: boolean }) {
  // glass: the buyer home's categories (owner, 2026-12-21) — no box behind
  // them, a little bigger, frosted white chips.
  const big = glass
  return (
    <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-0.5">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          aria-pressed={chip.on}
          onClick={chip.onClick}
          className={`flex-shrink-0 inline-flex items-center gap-1.5 rounded-full font-semibold border whitespace-nowrap transition-colors ${
            big ? 'h-10 text-[13px]' : 'h-8 text-[12px]'
          } ${
            chip.img ? (big ? 'pl-1 pr-3.5' : 'pl-1 pr-3') : (big ? 'px-4' : 'px-3.5')
          } ${
            chip.on
              ? 'bg-gg-primary text-white border-gg-primary'
              : glass
                ? 'bg-white/60 backdrop-blur-md text-gray-900 border-white/80 shadow-[0_1px_6px_rgba(18,48,0,0.08)]'
                : 'bg-white text-gray-900 border-gg-line'
          }`}
        >
          {chip.img && (
            // eslint-disable-next-line @next/next/no-img-element -- 3 KB local icon; nothing to optimise
            <img src={chip.img} alt="" width={big ? 32 : 24} height={big ? 32 : 24} className={`${big ? 'w-8 h-8' : 'w-6 h-6'} rounded-full bg-white object-cover`} />
          )}
          {chip.label}
        </button>
      ))}
    </div>
  )
}
