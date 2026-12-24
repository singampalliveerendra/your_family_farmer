'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { CART_CARD, Svg } from '@/components/consumer/CartParts'

/* Shared look of the buyer's Settings and Account pages (2026-12-24). Only
 * looks live here; what a row opens is decided in the pages. */

export const GlobeIcon = () => <Svg><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" /></Svg>
export const RequestIcon = () => <Svg><path d="M4 10v4h3l8 4.5v-13L7 10H4Z" /><path d="M18.5 9.5a3.5 3.5 0 0 1 0 5M7.5 14.5 9 20h2.5l-1.3-4" /></Svg>
export const ReturnIcon = () => <Svg><path d="M9 7 4.5 11.5 9 16" /><path d="M4.5 11.5H15a4.5 4.5 0 0 1 0 9h-2" /></Svg>
export const LogoutIcon = () => <Svg><path d="M14 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H14" /><path d="M10.5 12H20M16.5 8.5 20 12l-3.5 3.5" /></Svg>
const PersonIcon = () => <Svg size={24}><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c.8-4 3.7-6 7.5-6s6.7 2 7.5 6" /></Svg>
export const ChevronIcon = () => <Svg size={18}><path d="m9.5 6 6 6-6 6" /></Svg>

/** First letter of the buyer's name, or a person when there is no name. */
export function AccountAvatar({ name }: { name?: string | null }) {
  const letter = Array.from(name?.trim() ?? '')[0]
  return (
    <span aria-hidden className="gg-serif w-14 h-14 rounded-full bg-gg-sage text-gg-primary flex items-center justify-center text-[24px] font-semibold flex-shrink-0">
      {letter ? letter.toUpperCase() : <PersonIcon />}
    </span>
  )
}

export function SettingsGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="gg-serif text-[17px] font-semibold text-gg-primary leading-tight mb-2">{title}</h2>}
      <div className={`${CART_CARD} divide-y divide-gg-line/50 overflow-hidden`}>{children}</div>
    </section>
  )
}

export const SETTINGS_ROW = 'w-full min-h-[56px] flex items-center gap-3 px-4 py-2.5 text-[15px] font-medium text-left'

export function SettingsIcon({ children }: { children: ReactNode }) {
  return <span aria-hidden className="w-6 flex items-center justify-center text-gg-muted flex-shrink-0">{children}</span>
}

export function SettingsRow({ href, icon, label }: { href: string; icon: ReactNode; label: string }) {
  return (
    <Link href={href} className={`${SETTINGS_ROW} text-gg-primary active:bg-gg-surface-low`}>
      <SettingsIcon>{icon}</SettingsIcon>
      <span className="flex-1 min-w-0 leading-snug">{label}</span>
      <span className="text-gg-muted/70 flex-shrink-0"><ChevronIcon /></span>
    </Link>
  )
}
