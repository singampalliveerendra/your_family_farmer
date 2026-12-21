'use client'

import { useLang } from '@/lib/LanguageContext'

/* "👨‍🌾 View profile" — the one look for every link to a farmer's page on the
 * buyer side (owner, 2026-12-21: not plain text). Visual only: the caller
 * wraps it in the Link, so where it goes and what a tap does stay theirs. */
export default function ViewProfilePill({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const { L } = useLang()
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-gg-sage border border-gg-line font-semibold text-gg-primary whitespace-nowrap ${
        size === 'md' ? 'pl-1.5 pr-3 py-1 text-[13px]' : 'pl-1 pr-2 py-0.5 text-[11px]'
      }`}
    >
      <span aria-hidden className={size === 'md' ? 'text-[16px] leading-none' : 'text-[13px] leading-none'}>👨‍🌾</span>
      {L('View profile', 'ప్రొఫైల్ చూడండి')}
    </span>
  )
}
