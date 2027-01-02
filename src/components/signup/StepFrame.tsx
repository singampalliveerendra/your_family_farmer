'use client'

import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { BTN_TEXT, SELLER_ERROR, SELLER_NOTE, SellerLanguage } from '@/components/farmer/SellerParts'

/* One slide of a step-by-step form: Back and "Step 2 of 4" on top, a few
 * questions in the middle, the buttons at the bottom. The screen slides in
 * (globals.css .step-fwd / .step-back): CSS only, so it costs nothing on a
 * slow phone. */

type Translate = (en: string, te: string) => string

export default function StepFrame({ stepKey, dir, position, title, badge, note, onBack, onNext, footer, error, inPage = false, children, L }: {
  stepKey: string
  dir: 'fwd' | 'back'
  /** null = not one of the counted screens. */
  position: { n: number; of: number } | null
  title: string
  /** A small word beside the title: "Optional". */
  badge?: string
  note?: ReactNode
  onBack?: () => void
  /** Enter / the keyboard's Go button does the same as the main button. */
  onNext?: () => void
  footer?: ReactNode
  error?: string
  /** Inside another page (the moderator's), not a screen of its own. */
  inPage?: boolean
  children: ReactNode
  L: Translate
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const first = useRef(true)
  // A new screen starts at its top, and a screen reader hears its question.
  useEffect(() => {
    if (first.current) { first.current = false; return }
    heading.current?.focus({ preventScroll: true })
    if (!inPage) window.scrollTo({ top: 0 })
  }, [stepKey, inPage])

  const submit = (e: FormEvent) => { e.preventDefault(); onNext?.() }
  return (
    <div className={inPage ? 'overflow-hidden rounded-2xl border border-gg-line bg-gg-surface text-gg-primary' : 'min-h-[100dvh] bg-gg-surface text-gg-primary'}>
      <form onSubmit={submit} noValidate className={`mx-auto flex w-full max-w-lg flex-col ${inPage ? 'min-h-[560px]' : 'min-h-[100dvh]'}`}>
        <header className={`z-10 bg-gg-surface px-4 pb-2.5 pt-2.5 ${inPage ? '' : 'sticky top-0'}`}>
          <div className="flex min-h-[44px] items-center justify-between gap-3">
            {onBack ? (
              <button type="button" onClick={onBack} aria-label={L('Back', 'వెనక్కి')} className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-gg-line bg-white active:bg-gg-surface-low">
                <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
              </button>
            ) : <span className="h-11 w-11" />}
            {position && <p className="text-[14px] font-semibold text-gg-muted">{L(`Step ${position.n} of ${position.of}`, `${position.of} లో ${position.n}వ దశ`)}</p>}
            {inPage ? <span className="h-11 w-11" /> : <SellerLanguage />}
          </div>
          {position && (
            <div role="progressbar" aria-valuemin={1} aria-valuemax={position.of} aria-valuenow={position.n} aria-label={L('Registration progress', 'నమోదు పురోగతి')} className="mt-2.5 flex gap-2">
              {Array.from({ length: position.of }, (_, i) => (
                <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-gg-surface-mid">
                  <span className="block h-full origin-left rounded-full bg-gg-primary transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${i < position.n ? 1 : 0})` }} />
                </span>
              ))}
            </div>
          )}
        </header>

        <div className="flex-1 overflow-x-clip px-4 pb-5 pt-2">
          <div key={stepKey} className={dir === 'fwd' ? 'step-fwd' : 'step-back'}>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 ref={heading} tabIndex={-1} className="gg-serif text-[26px] font-semibold leading-tight outline-none">{title}</h1>
              {badge && <span className="rounded-full border border-gg-line bg-gg-sage px-2.5 py-0.5 text-[13px] font-semibold">{badge}</span>}
            </div>
            {note && <div className={`${SELLER_NOTE} mt-1 !text-[15px]`}>{note}</div>}
            <div className="mt-4">{children}</div>
          </div>
        </div>

        {(footer || error) && (
          <footer className={`z-10 space-y-2.5 border-t border-gg-line/60 bg-gg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-2.5 ${inPage ? '' : 'sticky bottom-0'}`}>
            {error && <p role="alert" className={SELLER_ERROR}>{error}</p>}
            {footer}
          </footer>
        )}
      </form>
    </div>
  )
}

/** On the slide they come back to: nothing was lost, and the way out for someone else. */
export function SavedStrip({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  return (
    <div className="mb-4 flex min-h-[48px] items-center justify-between gap-3 rounded-xl bg-gg-sage px-3.5">
      <p className="text-[14px] font-medium leading-snug">{text}</p>
      <button type="button" onClick={onAction} className={`${BTN_TEXT} flex-shrink-0 underline underline-offset-4`}>{action}</button>
    </div>
  )
}
