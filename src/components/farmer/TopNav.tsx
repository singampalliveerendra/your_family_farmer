'use client'

import LanguageToggle from '@/components/LanguageToggle'
import BackButton from '@/components/BackButton'
import { useLang } from '@/lib/LanguageContext'

/** Height of this bar in px: the tab strip sticks right under it. */
export const TOP_NAV_HEIGHT = 69

export default function TopNav({ regionSlug }: { regionSlug: string }) {
  const { L } = useLang()
  return (
    <nav className="sticky top-0 z-30 h-[69px] bg-gg-surface/95 backdrop-blur-sm border-b border-gg-line">
      <div className="max-w-lg mx-auto h-full px-4 flex items-center gap-3">
        <BackButton
          round
          fallback={regionSlug ? `/region/${regionSlug}` : '/consumer'}
          className="w-11 h-11 rounded-2xl bg-white border border-gg-line text-gg-primary flex items-center justify-center flex-shrink-0 active:bg-gg-sage"
        />
        <p className="gg-serif flex-1 min-w-0 text-[20px] font-semibold text-gg-primary leading-tight">{L('Farm profile', 'పొలం ప్రొఫైల్')}</p>
        <LanguageToggle variant="light" />
      </div>
    </nav>
  )
}
