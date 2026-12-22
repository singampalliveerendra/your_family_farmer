'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useLang } from '@/lib/LanguageContext'
import LanguageToggle from '@/components/LanguageToggle'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import BrandLogo from '@/components/BrandLogo'
import { HEADER_AT_TOP, nextHeaderScroll } from '@/lib/headerHide'

type ActiveTab = 'consumer' | 'farmer' | 'delivery' | 'moderator'

// Optional location control shown in the top bar (right side). Only the consumer browse page passes it; other pages omit it.
type LocationControl = { name: string; onClick: () => void }

export default function GlobalNav({
  location,
  hideOnScroll = false,
}: {
  // Kept for backward-compat with callers that still pass it; it no longer
  // drives any highlight.
  activeTab?: ActiveTab
  location?: LocationControl
  /** Slide away on scroll down, back on a small scroll up (buyer home). */
  hideOnScroll?: boolean
}) {
  const { L } = useLang()
  const { state, consumer, openAuth, suspendedReason, dismissSuspension } = useConsumerAuth()

  const navRef = useRef<HTMLElement>(null)
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    if (!hideOnScroll) return
    let s = { ...HEADER_AT_TOP, turnY: window.scrollY, lastY: window.scrollY }
    const onScroll = () => {
      const maxY = document.documentElement.scrollHeight - window.innerHeight
      s = nextHeaderScroll(s, window.scrollY, navRef.current?.offsetHeight ?? 0, maxY)
      setHidden(s.hidden)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [hideOnScroll])

  return (
    // Green farm drawing behind the Go Grameen header (owner, 2026-12-21,
    // replaces the cream line-drawing): covers the whole bar, plain green in
    // the middle behind the logo and location. #d5e9c4 is the drawing's own
    // green, shown while it loads.
    <nav
      ref={navRef}
      // Tabbing into it from the keyboard brings it back.
      onFocusCapture={() => setHidden(false)}
      className={`sticky top-0 z-50 border-b border-gg-line bg-[#d5e9c4] bg-[url('/banners/header-green.webp')] bg-no-repeat bg-cover bg-center sm:bg-[length:auto_100%] sm:bg-right transition-transform duration-200 ease-out motion-reduce:transition-none ${
        hidden ? '-translate-y-full' : ''
      }`}
    >
      {/* Logo row — cream header, deep-green logo (Stitch design, 2026-12-21). */}
      <div className="flex items-center justify-between px-4 pt-3 pb-2 gap-1.5">
        {/* Brand never shrinks: at 390px it must always read in full. */}
        <Link href="/consumer" className="flex items-center gap-2.5 flex-shrink-0">
          <BrandLogo variant="light" />
        </Link>

        <div className="flex items-center gap-1.5 min-w-0">
          <div className="flex-shrink-0">
            <LanguageToggle variant="light" />
          </div>
          {/* Logged-out users get a Login button. Once signed in, the account
              links (orders, address, complaints, log out, switch role) live on
              the bottom bar's Settings tab — no second menu up here. */}
          {state.status === 'loading' || consumer ? null : (
            <button
              onClick={openAuth}
              className="text-[12px] font-semibold text-white bg-gg-primary active:bg-gg-primary-2 rounded-full px-3.5 py-1.5 leading-tight flex-shrink-0"
            >
              {L('Login', 'లాగిన్')}
            </button>
          )}
        </div>
      </div>

      {/* Location row — only the buyer home passes it. */}
      {location ? (
        <div className="flex items-center gap-2 px-4 pb-2.5">
          <button
            onClick={location.onClick}
            aria-label={L('Set location', 'లొకేషన్ పెట్టండి')}
            className="inline-flex items-center gap-1 min-w-0 text-gg-primary active:opacity-70"
          >
            <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="flex-shrink-0 text-gg-tertiary">
              <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" />
            </svg>
            <span className="truncate text-[13px] font-semibold">{location.name || L('Set your location', 'మీ లొకేషన్ పెట్టండి')}</span>
            <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0 text-gg-muted">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
      ) : null}

      {/* Suspension banner — shown when this account has been suspended by a
          moderator, surfacing the reason they gave. */}
      {suspendedReason && (
        <div className="bg-red-600 text-white px-4 py-2.5 flex items-start gap-2.5">
          <span className="text-base leading-none mt-0.5" aria-hidden>🚫</span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-black uppercase tracking-wide leading-tight">
              {L('Account suspended', 'ఖాతా నిలిపివేయబడింది')}
            </p>
            <p className="text-xs font-medium leading-snug mt-0.5 break-words">{suspendedReason}</p>
          </div>
          <button
            onClick={dismissSuspension}
            aria-label={L('Dismiss', 'కొట్టివేయి')}
            className="text-white/80 active:text-white text-lg leading-none px-1 flex-shrink-0"
          >
            ×
          </button>
        </div>
      )}
    </nav>
  )
}
