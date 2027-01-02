'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { SignupTerms } from '@/components/TermsParts'
import { rememberTerms } from '@/lib/terms'
import { useLang } from '@/lib/LanguageContext'
import WhatsAppPhoneVerify from '@/components/WhatsAppPhoneVerify'
import { isSignupOtpRequired } from '@/lib/signupOtpFlag'
import { clearFarmerLocalSession, farmerFetch, goToFarmerLogin, isFarmerSessionExpired, rememberFarmer } from '@/lib/farmer-auth-client'
import { clearDraft, draftKey, readDraft, writeDraft } from '@/lib/formDraft'
import { useStepHistory } from '@/lib/useStepHistory'
import { useGoBack } from '@/components/BackButton'
import {
  accountError, cleanAnswers, COUNTED_STEPS, EMPTY_ANSWERS, hasAnswers, isAccountStep, mergeAnswers, moreError, nextAccountStep, SIGNUP_STEPS, stepError,
  type AccountStep as Done, type Sells, type SignupAnswers, type SignupStep,
} from '@/lib/sellerSignup'
import StepFrame, { SavedStrip } from '@/components/signup/StepFrame'
import { LabelWithNote, STEP_LABEL } from '@/components/signup/Choices'
import AggregatorAgreement from '@/components/signup/AggregatorAgreement'
import { AccountStep, DeliveryStep, MoreStep, PlaceStep, stepHeading } from '@/components/signup/SignupSteps'
import { BTN_OUTLINE, BTN_PRIMARY, BTN_TEXT, SELLER_INPUT, SellerField } from '@/components/farmer/SellerParts'

/* Registration in four slides, for a farmer (/farmer/signup) and an aggregator
 * (/aggregator/signup): the page only decides which "I sell" is already tapped.
 * The rules and the reasons are in src/lib/sellerSignup.ts.
 *
 * Nothing typed is ever lost: until the account exists the answers are kept on
 * this phone (never the password); after that every slide is also saved to the
 * account. */

type Draft = { step: SignupStep; answers: SignupAnswers }

export default function SellerSignup({ sells }: { sells: Sells }) {
  const { L } = useLang()
  const goBack = useGoBack()
  const { step, dir, go, open, close, back } = useStepHistory<SignupStep>('seller-signup', SIGNUP_STEPS)
  const newKey = draftKey('signup', sells === 'collect' ? 'new-aggregator' : 'new')
  const [a, setA] = useState<SignupAnswers>(() => ({ ...EMPTY_ANSWERS, sells }))
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [agreed, setAgreed] = useState(false)
  // Set once the account exists.
  const [accountId, setAccountId] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [continued, setContinued] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploads, setUploads] = useState(0)
  const [error, setError] = useState('')
  const [numberTaken, setNumberTaken] = useState(false)
  const [finished, setFinished] = useState(false)
  // WhatsApp phone verification, farmers only (while NEXT_PUBLIC_SIGNUP_OTP is on).
  const otpRequired = isSignupOtpRequired() && a.sells === 'own'
  // The pass names the number it was issued for; editing the phone voids it.
  const [otpPass, setOtpPass] = useState<{ phone: string; token: string } | null>(null)
  const signupToken = otpPass && otpPass.phone === a.phone ? otpPass.token : null

  const collects = a.sells === 'collect'
  const login = collects ? '/aggregator/login' : '/farmer/login'
  const set = useCallback((patch: Partial<SignupAnswers>) => { setA((cur) => ({ ...cur, ...patch })); setError(''); setNumberTaken(false) }, [])
  const countUpload = useCallback((n: 1 | -1) => setUploads((cur) => cur + n), [])
  const noInternet = L('No internet. Your details are safe, please try again.', 'ఇంటర్నెట్ లేదు. మీ వివరాలు భద్రం, మళ్ళీ ప్రయత్నించండి.')

  // ── Continue where they stopped ──
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      const params = new URLSearchParams(window.location.search)
      // Only someone with an account on this phone waits for the server.
      const known = params.has('continue') || !!localStorage.getItem('yff_farmer_id')
      const r = known ? await fetch('/api/farmer/signup', { credentials: 'same-origin', cache: 'no-store' }).catch(() => null) : null
      const j = r?.ok ? ((await r.json().catch(() => null)) as { step?: unknown; id?: unknown; answers?: unknown } | null) : null
      const id = typeof j?.id === 'string' ? j.id : null
      // The link to continue, opened after the login ran out: log in, then come back here.
      if (r?.ok && !id && params.has('continue')) { goToFarmerLogin(); return }
      const draft = id ? readDraft<Draft>(draftKey('signup', id)) : null
      if (id && (isAccountStep(j?.step) || draft)) {
        setAccountId(id)
        rememberFarmer(id)
        // Registered already, but the optional slide was still open: this phone has its answers.
        const unfinished = isAccountStep(j?.step) ? j.step : null
        setA(unfinished ? mergeAnswers(cleanAnswers(j?.answers), draft ? cleanAnswers(draft.answers) : null) : cleanAnswers(draft!.answers))
        setContinued(true)
        // Never past a slide the account still needs.
        const at = draft && draft.step !== 'ready' ? SIGNUP_STEPS.indexOf(draft.step) : -1
        const until = unfinished ? SIGNUP_STEPS.indexOf(unfinished) : SIGNUP_STEPS.indexOf('more')
        open(SIGNUP_STEPS[at < 1 || at > until ? until : at])
      } else {
        const saved = readDraft<Draft>(newKey)
        const phone = params.get('phone')?.replace(/\D/g, '').slice(-10) ?? ''
        const answers = saved ? cleanAnswers(saved.answers) : { ...EMPTY_ANSWERS, sells }
        // Prefilled when arriving from the login page's "no account" prompt.
        setA({ ...answers, phone: phone || answers.phone })
        setContinued(!!(answers.name || answers.phone))
        // Later slides need the account: always from the top.
        open('account')
      }
      setReady(true)
    })()
  }, [open, newKey, sells])

  // Kept on the phone as it is filled in. The password never is.
  useEffect(() => {
    if (!ready || finished) return
    if (accountId) writeDraft<Draft>(draftKey('signup', accountId), { step, answers: a })
    else if (hasAnswers(a)) writeDraft<Draft>(newKey, { step, answers: a })
  }, [a, step, accountId, ready, finished, newKey])

  // ── Saving ──
  // One at a time and in order. Each save carries every answer so far, so one
  // lost on a bad network is repaired by the next. null = saved.
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const save = (done: Done | 'more', answers: SignupAnswers): Promise<string | null> => {
    const run = async (): Promise<string | null> => {
      const r = await farmerFetch('/api/farmer/signup', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ done, ...answers }),
      })
      if (r.ok) return null
      const j = (await r.json().catch(() => null)) as { error?: string } | null
      return j?.error ?? L('Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్ళీ ప్రయత్నించండి.')
    }
    const p = queue.current.then(run).catch((e) => (isFarmerSessionExpired(e) ? '' : noInternet))
    queue.current = p
    return p
  }

  const createAccount = async () => {
    const bad = accountError(a, password)
    if (bad) { setError(L(bad.en, bad.te)); return }
    if (collects && !agreed) { setError(L('Tick the box to agree, then press Next.', 'అంగీకరిస్తూ బాక్స్‌లో టిక్ చేసి, తర్వాత నొక్కండి.')); return }
    if (otpRequired && !signupToken) { setError(L('Verify your number on WhatsApp first.', 'ముందు వాట్సాప్‌లో మీ నంబర్ ధృవీకరించండి.')); return }
    setBusy(true)
    const res = await fetch(collects ? '/api/aggregator/register' : '/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ name: a.name.trim(), phone: a.phone, password, ...(collects ? { terms_accepted: true } : { signupToken }) }),
    }).catch(() => null)
    const json = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res) { setError(noInternet); return }
    if (res.status === 409) {
      setNumberTaken(true)
      setError(collects
        ? L('This number already has an aggregator account. Please log in.', 'ఈ నంబర్‌తో అగ్రిగేటర్ ఖాతా ఇప్పటికే ఉంది. లాగిన్ అవ్వండి.')
        : L('This number already has a farmer account. Please log in.', 'ఈ నంబర్‌తో రైతు ఖాతా ఇప్పటికే ఉంది. లాగిన్ అవ్వండి.'))
      return
    }
    if (!res.ok || !json?.farmerId) { setError(json?.error ?? L('Could not create account.', 'ఖాతా సృష్టించలేకపోయాం.')); return }
    const id = json.farmerId as string
    rememberFarmer(id, json.farmerSlug)
    if (collects) rememberTerms(id) // recorded with the account
    else {
      // They agreed under the button. If this is lost on a bad network, the
      // first "Add product" asks once.
      void fetch('/api/terms', { method: 'POST', credentials: 'same-origin', keepalive: true })
        .then((r) => { if (r.ok) rememberTerms(id) })
        .catch(() => null)
    }
    clearDraft(newKey)
    setPassword('')
    setContinued(false)
    setAccountId(id)
    go('place')
  }

  const finish = () => {
    if (accountId) clearDraft(draftKey('signup', accountId))
    setFinished(true)
    setError('')
    close('ready')
  }

  const next = async () => {
    if (busy || !ready) return
    setError('')
    if (step === 'account') {
      if (!accountId) { await createAccount(); return }
      const bad = accountError(a, null)
      if (bad) { setError(L(bad.en, bad.te)); return }
      setContinued(false)
      go('place')
      return
    }
    if (step === 'more') {
      if (uploads > 0) { setError(L('Wait a moment, the photo is still being added.', 'కొంచెం ఆగండి, ఫోటో ఇంకా చేరుతోంది.')); return }
      const bad = moreError(a)
      if (bad) { setError(L(bad.en, bad.te)); return }
      setBusy(true)
      const failed = await save('more', a)
      setBusy(false)
      if (failed !== null) setError(failed)
      else finish()
      return
    }
    if (!isAccountStep(step)) return
    const bad = stepError(step, a)
    if (bad) { setError(L(bad.en, bad.te)); return }
    setContinued(false)
    // The next slide comes in at once; the answer is saved behind it.
    const after = nextAccountStep(step)
    if (after) { void save(step, a); go(after); return }
    // The last must-fill slide: registration is done only when this is saved.
    setBusy(true)
    const failed = await save(step, a)
    setBusy(false)
    if (failed !== null) setError(failed)
    else go('more')
  }

  const startAgain = async () => {
    clearDraft(newKey)
    if (accountId) {
      // Another person on this phone. The account stays as it is: its owner can
      // log in and continue.
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => null)
      clearFarmerLocalSession()
    }
    setAccountId(null)
    setA({ ...EMPTY_ANSWERS, sells })
    setPassword('')
    setAgreed(false)
    setContinued(false)
    setError('')
    open('account')
  }

  if (step === 'ready') return <Ready a={a} L={L} />

  const heading = stepHeading(step, a, true, L)
  const label = busy
    ? step === 'account' ? L('Creating account…', 'ఖాతా సృష్టిస్తోంది…') : L('Saving…', 'సేవ్ అవుతోంది…')
    : step === 'more' ? L('Continue', 'కొనసాగించండి') : L('Next', 'తర్వాత')
  const main = <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full !min-h-[54px] !text-[17px]`}>{label}</button>
  return (
    <main>
      <StepFrame
        stepKey={step} dir={dir} position={{ n: COUNTED_STEPS.indexOf(step) + 1, of: COUNTED_STEPS.length }} L={L}
        title={heading.title} badge={heading.badge} note={accountId && step === 'account' ? undefined : heading.note}
        onBack={step === 'account' ? () => goBack(login) : back} onNext={() => void next()} error={error}
        footer={
          step === 'more' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" disabled={busy} onClick={finish} className={`${BTN_OUTLINE} !min-h-[54px] !text-[17px]`}>{L('Skip', 'వదిలేయండి')}</button>
              {main}
            </div>
          ) : (
            <>
              {numberTaken && <Link href={login} className={`${BTN_OUTLINE} w-full`}>{L('Log in', 'లాగిన్')}</Link>}
              {main}
              {step === 'account' && !accountId && !collects && <SignupTerms className="text-gg-muted" />}
            </>
          )
        }
      >
        {continued && (
          <SavedStrip text={L('Your details are saved.', 'మీ వివరాలు భద్రం.')} action={accountId ? L('Use another number', 'వేరే నంబర్ వాడండి') : L('Start again', 'మళ్ళీ మొదలు పెట్టండి')} onAction={() => void startAgain()} />
        )}

        {step === 'account' && (
          <div className="space-y-4">
            <AccountStep a={a} set={set} self fixed={!!accountId} L={L} />
            {otpRequired && !accountId && (
              <WhatsAppPhoneVerify phone={a.phone} userType="farmer" key={a.phone} verified={!!signupToken} onVerified={(token) => setOtpPass({ phone: a.phone, token })} />
            )}
            {!accountId && (
              <SellerField labelClass={STEP_LABEL} label={<LabelWithNote label={L('Password', 'పాస్‌వర్డ్')} note={L('At least 6 characters', 'కనీసం 6 అక్షరాలు')} />}>
                {(id) => (
                  <div className="relative">
                    <input
                      id={id} type={showPass ? 'text' : 'password'} autoComplete="new-password" enterKeyHint="go" maxLength={128}
                      value={password} onChange={(e) => { setPassword(e.target.value); setError('') }} className={`${SELLER_INPUT} !pr-20`}
                    />
                    <button type="button" onClick={() => setShowPass((v) => !v)} className="absolute right-1 top-1/2 min-h-[44px] -translate-y-1/2 px-3 text-[14px] font-semibold text-gg-primary">
                      {showPass ? L('Hide', 'దాచు') : L('Show', 'చూపు')}
                    </button>
                  </div>
                )}
              </SellerField>
            )}
            {!accountId && collects && <AggregatorAgreement on={agreed} onChange={(on) => { setAgreed(on); setError('') }} L={L} />}
            {!accountId && (
              <p className="text-center text-[15px] text-gg-muted">
                {L('Already have an account?', 'ఇప్పటికే ఖాతా ఉందా?')}{' '}
                <Link href={login} className={`${BTN_TEXT} !text-[15px] underline underline-offset-4`}>{L('Log in', 'లాగిన్')}</Link>
              </p>
            )}
          </div>
        )}
        {step === 'place' && <PlaceStep a={a} set={set} self L={L} />}
        {step === 'delivery' && <DeliveryStep a={a} set={set} self L={L} />}
        {step === 'more' && <MoreStep a={a} set={set} self onBusy={countUpload} L={L} />}
      </StepFrame>
    </main>
  )
}

function Ready({ a, L }: { a: SignupAnswers; L: (en: string, te: string) => string }) {
  const collects = a.sells === 'collect'
  const home = collects ? '/aggregator/dashboard' : '/farmer/dashboard'
  const name = a.name.trim()
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-gg-surface px-5 pb-10 text-center text-gg-primary">
      <div className="step-fwd w-full max-w-sm">
        <div className="relative mx-auto h-20 w-20">
          <span aria-hidden className="order-success-ring bg-gg-sage" />
          <span aria-hidden className="order-success-icon relative flex h-20 w-20 items-center justify-center rounded-full bg-gg-primary">
            <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.500 4.500 4.500L19 7.500" /></svg>
          </span>
        </div>
        <h1 className="gg-serif mt-6 text-[28px] font-semibold leading-tight">{L('Account ready', 'ఖాతా సిద్ధం')}</h1>
        <p className="mt-2 break-words text-[16px] text-gg-muted">
          {collects
            ? L(`Welcome, ${name}. Now add the farmers you collect from.`, `స్వాగతం, ${name}. ఇప్పుడు మీరు సేకరించే రైతులను చేర్చండి.`)
            : L(`Welcome, ${name}. Now add what you sell.`, `స్వాగతం, ${name}. ఇప్పుడు మీరు అమ్మేది చేర్చండి.`)}
        </p>
        <Link href={collects ? '/aggregator/farmers' : `${home}?add=produce`} replace className={`${BTN_PRIMARY} mt-8 w-full !min-h-[56px] !text-[17px]`}>
          {collects ? L('Add my first farmer', 'నా మొదటి రైతును చేర్చండి') : L('Add my first product', 'నా మొదటి ఉత్పత్తి చేర్చండి')}
        </Link>
        {/* src/lib/sellerVisibility.ts: without a Selling plan buyers see nothing of theirs. */}
        {collects && (
          <p className="mt-4 text-[14px] leading-relaxed text-gg-muted">
            {L('Buyers see your products once you have a Selling plan.', 'Selling ప్లాన్ తీసుకున్న తర్వాత మీ ఉత్పత్తులు కొనుగోలుదారులకు కనిపిస్తాయి.')}{' '}
            <Link href="/aggregator/subscription" replace className="font-semibold text-gg-primary underline underline-offset-4">{L('See plans', 'ప్లాన్లు చూడండి')}</Link>
          </p>
        )}
        <Link href={`${home}?edit=profile`} replace className={`${BTN_TEXT} mt-3 underline underline-offset-4`}>{L('Fill more details', 'మరిన్ని వివరాలు నింపండి')}</Link>
      </div>
    </main>
  )
}
