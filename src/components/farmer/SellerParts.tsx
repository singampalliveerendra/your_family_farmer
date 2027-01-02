'use client'

import { useId, type ReactNode } from 'react'
import { CART_CARD, Svg } from '@/components/consumer/CartParts'
import { ChevronIcon } from '@/components/consumer/AccountParts'
import LanguageToggle from '@/components/LanguageToggle'
import { useLang } from '@/lib/LanguageContext'

/* The look of the farmer's and aggregator's own screens (owner's Stitch design,
 * 2026-12-24): the same white cards on cream as the shop. Looks only; every
 * rule lives in the dashboard and its parts. */

export const SELLER_CARD = `${CART_CARD} p-4`
export const SELLER_TITLE = 'gg-serif text-[18px] font-semibold text-gg-primary leading-tight'
export const SELLER_NOTE = 'text-[13px] text-gg-muted leading-snug'
/* 16px text: a smaller size makes the iPhone zoom in when the box is tapped. */
export const SELLER_INPUT =
  'w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-gg-line bg-gg-surface text-[16px] text-gg-primary placeholder:text-gg-muted/60 focus:outline-none focus:border-gg-primary'
export const SELLER_LABEL = 'block text-[14px] font-medium text-gg-primary mb-1.5 leading-snug'
export const SELLER_ERROR = 'text-[13px] font-semibold text-red-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5 leading-snug'

const BTN = 'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-[15px] font-semibold leading-tight text-center disabled:opacity-50 [&_svg]:flex-shrink-0'
export const BTN_PRIMARY = `${BTN} bg-gg-primary text-white active:bg-gg-primary-2`
export const BTN_OUTLINE = `${BTN} border border-gg-line bg-white text-gg-primary active:bg-gg-surface-low`
export const BTN_SAGE = `${BTN} bg-gg-sage text-gg-primary active:bg-gg-surface-mid`
/** A word you can tap: small text, full-size touch area. */
export const BTN_TEXT = 'inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-gg-primary active:opacity-60 disabled:opacity-50'
export const BTN_TEXT_RED = 'inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-red-700 active:opacity-60 disabled:opacity-50'

export const ShareIcon = () => <Svg><circle cx="6" cy="12" r="2.500" /><circle cx="17" cy="5.500" r="2.500" /><circle cx="17" cy="18.500" r="2.500" /><path d="m8.300 10.800 6.400-4M8.300 13.200l6.400 4" /></Svg>
export const StoreIcon = () => <Svg><path d="M4 9.500 5.500 4h13L20 9.500M4 9.500V20h16V9.500M4 9.500c0 1.400 1.200 2.500 2.700 2.500s2.600-1.100 2.600-2.500c0 1.400 1.200 2.500 2.700 2.500s2.700-1.100 2.700-2.500c0 1.400 1.100 2.500 2.600 2.500S20 10.900 20 9.500" /></Svg>
export const PeopleIcon = () => <Svg size={22}><circle cx="9" cy="8" r="3.500" /><path d="M2.500 20c0-3.500 2.700-6 6.500-6s6.500 2.500 6.500 6" /><path d="M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500c2.200.8 3.500 2.800 3.500 5.500" /></Svg>
export const BellIcon = () => <Svg size={22}><path d="M6 16v-5a6 6 0 1 1 12 0v5l1.500 2h-15L6 16Z" /><path d="M10.300 20.500a2 2 0 0 0 3.400 0" /></Svg>
export const BoxIcon = () => <Svg size={22}><path d="m12 3 8 4.500v9L12 21l-8-4.500v-9L12 3Z" /><path d="m4 7.500 8 4.500 8-4.500M12 12v9" /></Svg>
export const TagIcon = () => <Svg size={22}><path d="M3.500 12V4h8l9 9-8 8-9-9Z" /><circle cx="8" cy="8.500" r="1.300" /></Svg>
export const FormIcon = () => <Svg size={22}><path d="M6 3h12v18H6z" /><path d="M9 8h6M9 12h6M9 16h3" /></Svg>
export const CloseIcon = ({ size = 20 }: { size?: number }) => <Svg size={size}><path d="M6 6l12 12M18 6 6 18" /></Svg>
export const LeafIcon = () => <Svg size={22}><path d="M20 4c-9 0-15 4-15 10.500 0 3 2 5.500 5.500 5.500C17 20 20 13 20 4Z" /><path d="M4 21c2-5 5.500-8.500 10-10.500" /></Svg>
export const TargetIcon = () => <Svg><circle cx="12" cy="12" r="6.500" /><circle cx="12" cy="12" r="1.500" /><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3" /></Svg>
export const BankIcon = () => <Svg size={22}><path d="M3.500 9.500 12 4l8.500 5.500h-17Z" /><path d="M6 10v7M10 10v7M14 10v7M18 10v7M3.500 20h17" /></Svg>
export const CameraIcon = () => <Svg size={18}><path d="M4 7.500h3.500L9 5h6l1.500 2.500H20V19H4V7.500Z" /><circle cx="12" cy="13" r="3.500" /></Svg>
export const GalleryIcon = () => <Svg size={18}><rect x="3.500" y="5" width="17" height="14" rx="1.500" /><path d="m4 16.500 5-5 4 4 2.500-2.500 4.500 4.500" /><circle cx="15.500" cy="9.500" r="1.200" /></Svg>
export const PencilIcon = () => <Svg size={18}><path d="M4 20l1-4.500L16.500 4 20 7.500 8.500 19 4 20Z" /><path d="m14 6.500 3.500 3.500" /></Svg>

/** The round picture-behind-an-icon used at the start of a card. */
export function IconDot({ tone = 'sage', children }: { tone?: 'sage' | 'warn' | 'onDark'; children: ReactNode }) {
  const c = tone === 'warn' ? 'bg-gg-warn-bg text-gg-on-warn-bg' : tone === 'onDark' ? 'bg-white/15 text-white' : 'bg-gg-sage text-gg-primary'
  return <span aria-hidden className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full ${c}`}>{children}</span>
}

/** A titled card. */
export function SellerSection({ title, note, right, children }: { title: string; note?: ReactNode; right?: ReactNode; children?: ReactNode }) {
  return (
    <section aria-label={title} className={SELLER_CARD}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className={SELLER_TITLE}>{title}</h2>
          {note && <p className={`${SELLER_NOTE} mt-1`}>{note}</p>}
        </div>
        {right}
      </div>
      {children && <div className="mt-3.5">{children}</div>}
    </section>
  )
}

/** A name above a box. `children` gets the id, so tapping the name focuses the box. */
export function SellerField({ label, help, labelClass = SELLER_LABEL, children }: { label: ReactNode; help?: ReactNode; labelClass?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      {help && <p className={`${SELLER_NOTE} -mt-0.5 mb-2`}>{help}</p>}
      {children(id)}
    </div>
  )
}

/** Title and round close button, at the top of a sheet. */
export function SheetHeader({ title, note, language = false, onClose }: { title: string; note?: string; language?: boolean; onClose: () => void }) {
  const { L } = useLang()
  return (
    <div className="flex flex-shrink-0 items-center gap-2.5 border-b border-gg-line/60 bg-gg-surface px-4 py-3">
      <div className="min-w-0 flex-1">
        <h2 className="gg-serif text-[20px] font-semibold leading-tight text-gg-primary">{title}</h2>
        {note && <p className={`${SELLER_NOTE} mt-0.5`}>{note}</p>}
      </div>
      {language && <SellerLanguage />}
      <button
        type="button"
        onClick={onClose}
        aria-label={L('Close', 'మూసివేయి')}
        className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-gg-line bg-white text-gg-primary active:bg-gg-surface-low"
      >
        <CloseIcon />
      </button>
    </div>
  )
}

/** The EN / తె switch with buttons big enough for a thumb. */
export function SellerLanguage() {
  return <div className="flex-shrink-0 [&_button]:min-h-[36px] [&_button]:min-w-[38px]"><LanguageToggle variant="light" /></div>
}

export const SELLER_ROW = 'w-full min-h-[56px] flex items-center gap-3 px-4 py-2.5 text-left text-[15px] font-medium text-gg-primary active:bg-gg-surface-low disabled:opacity-60'
export const RowChevron = () => <span aria-hidden className="flex-shrink-0 text-gg-muted/70"><ChevronIcon /></span>

/** ₹18,450 */
export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`
