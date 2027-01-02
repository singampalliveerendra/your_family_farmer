'use client'

import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { farmerFetch } from '@/lib/farmer-auth-client'
import { rememberTerms, TERMS_CODE, termsRemembered } from '@/lib/terms'

/* The Terms of use wherever they are accepted: the line at sign-up, the tick on
 * a review, and the one-time question before a seller's next product. */

// A new tab, so a half-filled form is still there when they come back.
const LINK = 'font-semibold underline underline-offset-2'
const TermsLink = ({ children }: { children: ReactNode }) => <Link href="/terms" target="_blank" className={LINK}>{children}</Link>
const PrivacyLink = ({ children }: { children: ReactNode }) => <Link href="/privacy" target="_blank" className={LINK}>{children}</Link>

/** "I agree to the Terms of use and Privacy policy", with both as links.
 *  `plus` = one more thing agreed to: the verb ends the Telugu sentence, so it
 *  cannot simply be added after. */
export function AgreeText({ plus }: { plus?: ReactNode }) {
  const { lang } = useLang()
  return lang === 'te'
    ? <>నేను <TermsLink>వినియోగ నిబంధనలు</TermsLink>, <PrivacyLink>గోప్యతా విధానం</PrivacyLink>{plus && <>, {plus}</>} అంగీకరిస్తున్నాను</>
    : plus
      ? <>I agree to the <TermsLink>Terms of use</TermsLink>, <PrivacyLink>Privacy policy</PrivacyLink> and {plus}</>
      : <>I agree to the <TermsLink>Terms of use</TermsLink> and <PrivacyLink>Privacy policy</PrivacyLink></>
}

/** Under "Create account": pressing the button is the yes, no extra step. */
export function SignupTerms({ className = '' }: { className?: string }) {
  const { L } = useLang()
  return (
    <p className={`text-center text-[13px] leading-relaxed ${className}`}>
      {L('By creating an account,', 'ఖాతా సృష్టించడం ద్వారా,')} <AgreeText />
    </p>
  )
}

export function TermsTick({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-[44px] cursor-pointer select-none items-center gap-3 text-[14px] leading-snug text-gg-primary">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 flex-shrink-0 accent-gg-primary" />
      <span><AgreeText /></span>
    </label>
  )
}

/** A review form's terms: asked once on this phone, and again only if the server
 *  says this account has not accepted yet. */
export function useReviewTerms() {
  const { L } = useLang()
  const [again, setAgain] = useState(false)
  const [on, setOn] = useState(false)
  const needed = again || !termsRemembered('buyer')
  return {
    tick: needed ? <TermsTick on={on} onChange={setOn} /> : null,
    /** What to say when they press Submit without the tick; '' = go ahead. */
    missing: needed && !on ? L('Please tick the box to agree to the terms.', 'నిబంధనలకు అంగీకరిస్తూ బాక్స్‌లో టిక్ చేయండి.') : '',
    accepting: needed && on,
    /** Call with the server's answer. True = it wants the tick, show it. */
    refused: (code: unknown): boolean => {
      if (code !== TERMS_CODE) return false
      setAgain(true)
      return true
    },
    accepted: () => rememberTerms('buyer'),
  }
}

/** Around a seller's "Add product" form: who joined before the terms existed
 *  accepts them once. A failed check lets them through: a bad network must not
 *  stop a farmer from selling. */
export function SellerTermsGate({ sellerId, skip = false, onClose, children }: {
  sellerId: string
  skip?: boolean
  onClose?: () => void
  children: ReactNode
}) {
  const { L } = useLang()
  const [state, setState] = useState<'checking' | 'ask' | 'ok'>(() => (skip || termsRemembered(sellerId) ? 'ok' : 'checking'))
  const [on, setOn] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (state !== 'checking') return
    let live = true
    farmerFetch('/api/terms')
      .then(async (r) => (r.ok ? ((await r.json()) as { accepted?: boolean }).accepted !== false : null))
      .catch(() => null)
      .then((accepted) => {
        if (!live) return
        if (accepted) rememberTerms(sellerId)
        setState(accepted === false ? 'ask' : 'ok')
      })
    return () => { live = false }
  }, [state, sellerId])

  if (state === 'ok') return <>{children}</>
  if (state === 'checking') {
    return <p role="status" className="px-5 py-14 text-center text-[15px] text-gg-muted">{L('Loading…', 'లోడ్ అవుతోంది…')}</p>
  }

  const accept = async () => {
    setSaving(true)
    setError('')
    const r = await farmerFetch('/api/terms', { method: 'POST' }).catch(() => null)
    setSaving(false)
    if (!r?.ok) { setError(L('Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్ళీ ప్రయత్నించండి.')); return }
    rememberTerms(sellerId)
    setState('ok')
  }

  return (
    <div className="space-y-4 rounded-2xl border border-gg-line bg-white px-5 py-6 text-gg-primary">
      <h3 className="gg-serif text-[21px] font-semibold leading-tight">{L('One thing before you add a product', 'ఉత్పత్తి చేర్చే ముందు ఒక్క విషయం')}</h3>
      <p className="text-[15px] leading-relaxed text-gg-muted">
        {L('Please read our Terms of use and agree once. We will not ask again.', 'మా వినియోగ నిబంధనలు చదివి ఒక్కసారి అంగీకరించండి. మళ్ళీ అడగము.')}
      </p>
      <TermsTick on={on} onChange={setOn} />
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[14px] text-red-700">{error}</p>}
      <div className="flex gap-3">
        {onClose && (
          <button type="button" onClick={onClose} className="min-h-[50px] flex-1 rounded-xl border border-gg-line bg-white text-[15px] font-semibold">
            {L('Not now', 'ఇప్పుడు కాదు')}
          </button>
        )}
        <button type="button" onClick={() => void accept()} disabled={!on || saving} className="min-h-[50px] flex-1 rounded-xl bg-gg-primary text-[15px] font-bold text-white disabled:opacity-50">
          {saving ? L('Saving…', 'సేవ్ అవుతోంది…') : L('Continue', 'కొనసాగించండి')}
        </button>
      </div>
    </div>
  )
}
