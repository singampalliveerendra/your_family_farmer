'use client'

import type { ReactNode } from 'react'
import { CART_CARD, Svg } from '@/components/consumer/CartParts'

/* Small shared pieces of the farmers list and a farmer's public page
 * (2026-12-24), same look as the orders and product pages. Looks only. */

export const SearchIcon = () => <Svg><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.800-4.800" /></Svg>
export const PeopleIcon = () => <Svg size={18}><circle cx="9" cy="8" r="3.500" /><path d="M2.500 20a6.500 6.500 0 0 1 13 0M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500a6.500 6.500 0 0 1 3.500 5.500" /></Svg>
export const PlayIcon = () => <Svg size={24}><circle cx="12" cy="12" r="9" /><path d="M10 8.500v7l5.500-3.500z" fill="currentColor" /></Svg>

/** "Radhakrishna Anisetti" → "RA". */
const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((n) => Array.from(n)[0]).slice(0, 2).join('').toUpperCase()

/** The farmer's photo, or their initials when there is none. Size and border come from `className`. */
export function FarmerFace({ name, photo, className = '' }: { name: string; photo?: string | null; className?: string }) {
  return (
    <span className={`rounded-full bg-gg-sage text-gg-primary flex-shrink-0 overflow-hidden flex items-center justify-center gg-serif font-semibold ${className}`}>
      {photo
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={photo} alt="" loading="lazy" className="w-full h-full object-cover" />
        : <span aria-hidden>{initialsOf(name)}</span>}
    </span>
  )
}

/** Label on the left, value on the right. A row with no value is not drawn. */
export function FactRows({ rows }: { rows: Array<{ label: string; value: ReactNode }> }) {
  return (
    <dl className="divide-y divide-gg-line/40">
      {rows.filter((r) => r.value !== null && r.value !== undefined && r.value !== '').map((r) => (
        <div key={r.label} className="flex items-start justify-between gap-4 py-2.5 text-[14px]">
          <dt className="text-gg-muted">{r.label}</dt>
          <dd className="font-medium text-gg-primary text-right break-words min-w-0">{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className={`${CART_CARD} px-4 py-8 text-center text-[14px] text-gg-muted leading-snug`}>{children}</p>
}
