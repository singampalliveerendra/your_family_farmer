'use client'

import type { ReactNode } from 'react'

/* The look of the buyer cart (owner's Stitch design, 2026-12-22): white cards
 * with a thin line on cream, sage for what is picked, dark green to act.
 * Presentational only; every rule lives in Cart.tsx. */

export const CART_CARD = 'bg-white rounded-2xl border border-gg-line shadow-[0_1px_3px_rgba(18,48,0,0.04)]'
export const CART_INPUT = 'w-full min-h-[46px] px-3 py-2 rounded-xl border border-gg-line bg-gg-surface text-[15px] text-gg-primary placeholder:text-gg-muted/60 focus:outline-none focus:border-gg-primary'
export const CART_LABEL = 'block text-[12px] font-medium text-gg-muted mb-1'

export function CartSection({ id, title, note, children }: { id?: string; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    // scroll-mt: clears the sticky header when "Place order" jumps here.
    <section id={id} aria-label={title} className="scroll-mt-20 space-y-2">
      <div>
        <h2 className="gg-serif text-[17px] font-semibold text-gg-primary leading-tight">{title}</h2>
        {note && <p className="text-[12px] text-gg-muted mt-0.5 leading-snug">{note}</p>}
      </div>
      {children}
    </section>
  )
}

/** One pickable row: a radio dot, sage when picked. */
export function CartOption({ on, onPick, title, note, icon, disabled, right }: {
  on: boolean
  onPick: () => void
  title: ReactNode
  note?: ReactNode
  icon?: ReactNode
  disabled?: boolean
  right?: ReactNode
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={disabled}
      onClick={onPick}
      className={`w-full min-h-[52px] px-3 py-2.5 rounded-xl text-left flex items-center gap-3 transition-colors ${on ? 'bg-gg-sage' : 'active:bg-gg-surface-low'} ${disabled ? 'opacity-60' : ''}`}
    >
      {icon && <span className={`flex-shrink-0 ${on ? 'text-gg-primary' : 'text-gg-muted'}`}>{icon}</span>}
      <span className="flex-1 min-w-0">
        <span className={`block text-[14px] text-gg-primary leading-snug break-words ${on ? 'font-semibold' : 'font-medium'}`}>{title}</span>
        {note && <span className="block text-[12px] text-gg-muted leading-snug mt-0.5">{note}</span>}
      </span>
      {right}
      {!disabled && (
        <span aria-hidden className={`w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${on ? 'border-gg-primary' : 'border-gg-line'}`}>
          {on && <span className="w-2.5 h-2.5 rounded-full bg-gg-primary" />}
        </span>
      )}
    </button>
  )
}

export function CartTag({ tone = 'sage', children }: { tone?: 'sage' | 'warn'; children: ReactNode }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded-lg text-[11px] font-semibold leading-snug ${tone === 'warn' ? 'bg-gg-warn-bg text-gg-on-warn-bg' : 'bg-gg-sage text-gg-primary'}`}>
      {children}
    </span>
  )
}

/** Something the buyer has to fix before ordering. */
export function CartAlert({ children }: { children: ReactNode }) {
  return <p role="alert" className="text-[12px] font-semibold text-red-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5 leading-snug">{children}</p>
}

export function BillRow({ label, note, value }: { label: ReactNode; note?: ReactNode; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 text-[14px]">
      <span className="text-gg-muted min-w-0">
        {label}
        {note && <span className="block text-[11px] leading-snug">{note}</span>}
      </span>
      <span className="text-gg-primary tabular-nums whitespace-nowrap">{value}</span>
    </div>
  )
}

/* Inline icons: no icon font to download on 4G. */
export function Svg({ size = 20, children }: { size?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  )
}
export const BackIcon = () => <Svg size={22}><path d="M19 12H5" /><path d="m11 6-6 6 6 6" /></Svg>
export const TruckIcon = () => <Svg size={18}><path d="M2 6h12v10H2z" /><path d="M14 10h4l4 3.5V16h-8" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17.5" cy="17.5" r="1.8" /></Svg>
export const StallIcon = () => <Svg size={18}><path d="M3 9 4.5 4h15L21 9" /><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" /><path d="M5 12v8h14v-8" /></Svg>
export const LeafIcon = () => <Svg size={16}><path d="M5 19c0-8 5-13 14-14 0 9-5 14-12 14" /><path d="M5 21c1-5 4-8 8-10" /></Svg>
export const BinIcon = () => <Svg size={18}><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="m6 7 1 13h10l1-13" /><path d="M10 11v5M14 11v5" /></Svg>
export const PinIcon = () => <Svg><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></Svg>
export const PhonePayIcon = () => <Svg><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M11 18.500h2" /><path d="m9.5 10.5 1.8 1.8 3.4-3.6" /></Svg>
export const CashIcon = () => <Svg><rect x="2.5" y="6" width="19" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /><path d="M6 9.5v5M18 9.5v5" /></Svg>
export const TickIcon = () => <Svg size={30}><path d="m5 12.5 4.5 4.500L19 7.5" /></Svg>
export const BasketIcon = () => <Svg size={56}><path d="M3 10h18l-2 10H5L3 10Z" /><path d="m8 10 3-6M16 10l-3-6" /><path d="M9 14v3M12 14v3M15 14v3" /></Svg>
