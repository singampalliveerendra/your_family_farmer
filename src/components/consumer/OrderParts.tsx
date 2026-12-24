'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import BackButton from '@/components/BackButton'
import LanguageToggle from '@/components/LanguageToggle'
import { CART_CARD, Svg } from '@/components/consumer/CartParts'
import { useLang } from '@/lib/LanguageContext'

/* Shared look of the buyer's order screens (2026-12-24): the list, history,
 * details, and the sheets they open. Only looks live here — every rule about
 * an order stays in the pages and src/lib. */

export const ORDER_PRIMARY = 'w-full min-h-[50px] rounded-xl bg-gg-primary text-white font-bold text-[15px] px-4 flex items-center justify-center gap-2 active:bg-gg-primary-2 disabled:opacity-60'
export const ORDER_PLAIN = 'w-full min-h-[50px] rounded-xl bg-white border border-gg-line text-gg-primary font-semibold text-[15px] px-4 flex items-center justify-center gap-2 active:bg-gg-surface-low disabled:opacity-60'
export const ORDER_DANGER = 'w-full min-h-[50px] rounded-xl bg-white border border-red-300 text-red-700 font-semibold text-[15px] px-4 flex items-center justify-center gap-2 active:bg-red-50 disabled:opacity-60'

export const CalendarIcon = ({ size = 18 }: { size?: number }) => <Svg size={size}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></Svg>
export const CallIcon = ({ size = 18 }: { size?: number }) => <Svg size={size}><path d="M5 3.500h3.500l1.8 4.5-2.3 1.700a12 12 0 0 0 6.3 6.300l1.7-2.3 4.5 1.800V19a2 2 0 0 1-2.2 2A17 17 0 0 1 3 5.7 2 2 0 0 1 5 3.500Z" /></Svg>
export const ChatIcon = ({ size = 18 }: { size?: number }) => <Svg size={size}><path d="M20.5 11.500a8.3 8.3 0 0 1-12.3 7.300L3.5 20.500l1.7-4.500a8.3 8.3 0 1 1 15.3-4.500Z" /></Svg>
export const HelpIcon = ({ size = 18 }: { size?: number }) => <Svg size={size}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.300a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2-2.5 3.600M12 17h.01" /></Svg>
export const StarIcon = ({ size = 18 }: { size?: number }) => <Svg size={size}><path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.9-5.2 2.9 1-5.900L3.5 9.700l5.9-.8L12 3.500Z" /></Svg>
export const ReceiptIcon = ({ size = 18 }: { size?: number }) => <Svg size={size}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" /><path d="M9 8h6M9 12h6" /></Svg>
export const LockIcon = ({ size = 18 }: { size?: number }) => <Svg size={size}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3" /></Svg>
const CloseIcon = () => <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>

export function OrdersHeader({ title, fallback, language = true }: {
  title: string
  fallback: string
  /** Off on Settings, which has its own Language row. */
  language?: boolean
}) {
  return (
    <header className="sticky top-0 z-20 bg-gg-surface/95 backdrop-blur-sm border-b border-gg-line">
      <div className="max-w-lg mx-auto flex items-center gap-3 px-4 py-3">
        <BackButton
          round
          fallback={fallback}
          className="w-11 h-11 rounded-2xl bg-white border border-gg-line text-gg-primary flex items-center justify-center flex-shrink-0 active:bg-gg-sage"
        />
        <h1 className="gg-serif flex-1 min-w-0 text-[22px] font-semibold text-gg-primary leading-tight">{title}</h1>
        {language && <div className="flex-shrink-0 [&_button]:min-h-[36px]"><LanguageToggle variant="light" /></div>}
      </div>
    </header>
  )
}

/** Active | History — two pages, one tap apart. */
export function OrdersTabs({ on, active, history }: { on: 'active' | 'history'; active: number; history: number }) {
  const { L } = useLang()
  const tabs = [
    { key: 'active' as const, href: '/consumer/orders', label: L('Active', 'ప్రస్తుత'), n: active },
    { key: 'history' as const, href: '/consumer/orders/history', label: L('History', 'చరిత్ర'), n: history },
  ]
  const base = 'min-h-[44px] rounded-full flex items-center justify-center text-[14px] font-bold'
  return (
    <div className="grid grid-cols-2 bg-gg-surface-mid rounded-full p-1">
      {tabs.map((t) => t.key === on
        ? <span key={t.key} aria-current="page" className={`${base} bg-gg-primary text-white`}>{t.label} ({t.n})</span>
        : <Link key={t.key} href={t.href} className={`${base} text-gg-muted active:bg-gg-surface-low`}>{t.label}{t.n > 0 ? ` (${t.n})` : ''}</Link>)}
    </div>
  )
}

const TAG = {
  ok: 'bg-gg-success-bg text-gg-on-success-bg',
  wait: 'bg-gg-warn-bg text-gg-on-warn-bg',
  bad: 'bg-red-100 text-red-800',
  info: 'bg-gg-sage text-gg-primary',
  plain: 'bg-gg-surface-mid text-gg-muted',
}
export type OrderTone = keyof typeof TAG

export function OrderTag({ tone, children }: { tone: OrderTone; children: ReactNode }) {
  return <span className={`inline-block rounded-lg px-2 py-1 text-[12px] font-semibold leading-tight ${TAG[tone]}`}>{children}</span>
}

export const statusTone = (s: string): OrderTone =>
  s === 'approved' ? 'ok' : s === 'declined' ? 'bad' : s === 'cancelled' ? 'plain' : 'wait'

/** Status words are shared with other screens and start with a symbol; the
 *  coloured tag already says it here. */
export const plainStatus = (label: string) => label.replace(/^[^\p{L}]+/u, '')

/** An icon and one fact. */
export function OrderLine({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[14px] text-gg-primary leading-snug">
      <span className="w-5 h-5 text-gg-muted flex-shrink-0 flex items-center justify-center" aria-hidden>{icon}</span>
      <span className="min-w-0 break-words">{children}</span>
    </p>
  )
}

export function OrderCardBox({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className={`${CART_CARD} p-4`}>
      {title && <h2 className="gg-serif text-[17px] font-semibold text-gg-primary leading-tight mb-3">{title}</h2>}
      {children}
    </section>
  )
}

/** Nothing to show, or something to do first: log in, try again, browse. */
export function OrderNotice({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="py-14 px-6 text-center">
      {icon && <span className="mx-auto mb-4 w-16 h-16 rounded-full bg-gg-sage text-gg-primary flex items-center justify-center" aria-hidden>{icon}</span>}
      <p className="gg-serif text-[18px] font-semibold text-gg-primary leading-snug">{title}</p>
      {children && <div className="mt-5 max-w-xs mx-auto">{children}</div>}
    </div>
  )
}

export function OrderLoading() {
  const { L } = useLang()
  return (
    <div role="status" aria-label={L('Loading...', 'లోడ్ అవుతోంది')} className="space-y-3">
      {[0, 1].map((i) => <div key={i} className={`${CART_CARD} h-44 animate-pulse`} />)}
    </div>
  )
}

export type OrderStep = { label: string; sub: string; at?: string }

/** Where the order (or refund) has reached. Steps up to `current` are done. */
export function OrderSteps({ steps, current }: { steps: OrderStep[]; current: number }) {
  return (
    <ol>
      {steps.map((s, i) => {
        const done = i <= current
        return (
          <li key={s.label} aria-current={i === current ? 'step' : undefined} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className={`absolute left-[10px] top-6 bottom-0 w-0.5 ${i < current ? 'bg-gg-success' : 'bg-gg-line'}`} />}
            <span aria-hidden className={`relative w-[22px] h-[22px] rounded-full flex items-center justify-center flex-shrink-0 ${done ? 'bg-gg-success text-white' : 'bg-white border-2 border-gg-line'} ${i === current ? 'ring-4 ring-gg-success-bg' : ''}`}>
              {done && <Svg size={13}><path d="m5 12.5 4.5 4.500L19 7.5" strokeWidth="3" /></Svg>}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-[14px] leading-tight ${done ? 'font-semibold text-gg-primary' : 'text-gg-muted'}`}>{s.label}</p>
              <p className="text-[13px] text-gg-muted leading-snug mt-0.5">{s.sub}{s.at && done ? ` · ${s.at}` : ''}</p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** The code the buyer reads out at handover. */
export function HandoverCode({ title, code, note }: { title: string; code: string; note?: string }) {
  return (
    <div className="bg-gg-warn-bg text-gg-on-warn-bg rounded-2xl px-4 py-4 text-center">
      <p className="text-[14px] font-semibold leading-snug">{title}</p>
      <p className="text-[40px] font-black tracking-[0.2em] pl-[0.2em] mt-1 leading-tight tabular-nums">{code}</p>
      {note && <p className="text-[13px] mt-1 leading-snug">{note}</p>}
    </div>
  )
}

/** Bottom sheet for the order actions: cancel, feedback, complaint. */
export function OrderSheet({ title, onClose, locked = false, children }: {
  title: string
  onClose: () => void
  /** Mid-request: a stray tap outside must not close it. */
  locked?: boolean
  children: ReactNode
}) {
  const { L } = useLang()
  const close = () => { if (!locked) onClose() }
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[130] bg-black/50 flex items-end sm:items-center justify-center" onClick={close}>
      <div className="w-full sm:max-w-md bg-gg-surface rounded-t-[28px] sm:rounded-[28px] max-h-[92dvh] overflow-y-auto pb-[env(safe-area-inset-bottom)]" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-gg-surface px-5 pt-4 pb-2 flex items-center justify-between gap-3">
          <h2 className="gg-serif text-[21px] font-semibold text-gg-primary leading-tight min-w-0 break-words">{title}</h2>
          <button type="button" onClick={close} aria-label={L('Close', 'మూసివేయి')} className="w-11 h-11 -mr-2 rounded-full flex items-center justify-center text-gg-primary active:bg-gg-surface-mid flex-shrink-0">
            <CloseIcon />
          </button>
        </div>
        <div className="px-5 pt-1 pb-6 space-y-4">{children}</div>
      </div>
    </div>
  )
}

export function OrderStars({ value, onPick }: { value: number; onPick?: (n: number) => void }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((s) => {
        const star = <span aria-hidden className={s <= value ? 'text-[#f5b301]' : 'text-gg-line'}>★</span>
        return onPick
          ? <button key={s} type="button" onClick={() => onPick(s)} aria-label={`${s} stars`} aria-pressed={s === value} className="w-12 h-12 text-[38px] leading-none active:scale-110 transition-transform">{star}</button>
          : <span key={s} className="text-[26px] leading-none">{star}</span>
      })}
    </div>
  )
}
