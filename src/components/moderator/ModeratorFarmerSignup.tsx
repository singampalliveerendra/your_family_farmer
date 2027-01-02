'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { clearDraft, draftKey, readDraft, writeDraft } from '@/lib/formDraft'
import { useStepHistory } from '@/lib/useStepHistory'
import {
  accountError, cleanAnswers, COUNTED_STEPS, EMPTY_ANSWERS, hasAnswers, isAccountStep, moreError, SIGNUP_STEPS, stepError,
  type SignupAnswers, type SignupStep,
} from '@/lib/sellerSignup'
import StepFrame, { SavedStrip } from '@/components/signup/StepFrame'
import { AccountStep, DeliveryStep, MoreStep, PlaceStep, stepHeading } from '@/components/signup/SignupSteps'
import { BTN_OUTLINE, BTN_PRIMARY } from '@/components/farmer/SellerParts'
import type { Created } from '@/components/moderator/ModeratorFarmerForm'

/* "Register new farmer": the same four slides and rules as the seller's own
 * sign-up (src/components/signup/SellerSignup.tsx), for farmers and
 * aggregators — Farmer↔Moderator parity. No password: they set their own.
 *
 * The account is made after the third slide, the last must-fill one. Until then
 * the answers are kept in this browser, so a moderator who goes back or is
 * interrupted finds them filled in. The optional slide then adds to the
 * finished account, which is why there is no way back from it. */

const L = (en: string) => en
type Draft = { step: SignupStep; answers: SignupAnswers; created?: Created }

export default function ModeratorFarmerSignup({ zone, onCreated, onLeave }: {
  zone: string
  onCreated: (c: Created) => void
  onLeave: () => void
}) {
  const { step, dir, go, open, close, back } = useStepHistory<SignupStep>('moderator-signup', SIGNUP_STEPS)
  const key = draftKey('moderator-signup', zone)
  // Shown only after the login check, so never on the server: the saved
  // answers can be read straight away.
  const [draft] = useState(() => readDraft<Draft>(key))
  const [a, setA] = useState<SignupAnswers>(() => (draft ? cleanAnswers(draft.answers) : EMPTY_ANSWERS))
  // Set once they are registered.
  const [created, setCreated] = useState<Created | null>(draft?.created ?? null)
  const [continued, setContinued] = useState(draft !== null)
  const [busy, setBusy] = useState(false)
  const [uploads, setUploads] = useState(0)
  const [error, setError] = useState('')
  const set = useCallback((patch: Partial<SignupAnswers>) => { setA((cur) => ({ ...cur, ...patch })); setError('') }, [])
  const countUpload = useCallback((n: 1 | -1) => setUploads((cur) => cur + n), [])

  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (draft?.created) close('more')
    else open(draft && isAccountStep(draft.step) && !accountError(cleanAnswers(draft.answers), null) ? draft.step : 'account')
  }, [draft, open, close])

  useEffect(() => {
    if (step !== 'ready' && (created || hasAnswers(a))) writeDraft<Draft>(key, { step, answers: a, ...(created ? { created } : {}) })
  }, [a, step, key, created])

  const startAgain = () => { clearDraft(key); setCreated(null); setA(EMPTY_ANSWERS); setContinued(false); setError(''); open('account') }
  const finish = (c: Created) => { clearDraft(key); close('ready'); onCreated(c) }

  const send = async (url: string, method: 'POST' | 'PATCH', body: object): Promise<{ farmer?: Created; error?: string; step?: SignupStep }> => {
    setBusy(true)
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) }).catch(() => null)
    const json = r ? await r.json().catch(() => ({})) : null
    setBusy(false)
    if (!r) return { error: 'No internet. The details are safe, please try again.' }
    return r.ok && json?.farmer ? json : { error: json?.error ?? 'Could not save.', step: json?.step }
  }

  const next = async () => {
    if (busy) return
    setError('')
    if (step === 'more' && created) {
      if (uploads > 0) { setError('Wait a moment, the photo is still being added.'); return }
      const wrong = moreError(a)
      if (wrong) { setError(wrong.en); return }
      const r = await send(`/api/moderator/farmers/${created.id}`, 'PATCH', { more: a })
      if (r.error) setError(r.error)
      else finish(created)
      return
    }
    const bad = step === 'account' ? accountError(a, null) : isAccountStep(step) ? stepError(step, a) : null
    if (bad) { setError(bad.en); return }
    setContinued(false)
    if (step !== 'delivery') { go(SIGNUP_STEPS[SIGNUP_STEPS.indexOf(step) + 1]); return }
    const r = await send('/api/moderator/farmers', 'POST', { signup: a })
    if (!r.farmer) {
      setError(r.error ?? 'Could not save.')
      // The slide the answer belongs to, e.g. a number that is already taken.
      if (r.step && r.step !== step && SIGNUP_STEPS.includes(r.step)) open(r.step)
      return
    }
    setCreated(r.farmer)
    close('more')
  }

  if (step === 'ready' || (step === 'more' && !created)) return null
  const heading = stepHeading(step, a, false, L)
  const main = (
    <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full !min-h-[54px] !text-[17px]`}>
      {busy ? 'Saving…' : step === 'more' ? 'Continue' : step === 'delivery' ? 'Register' : 'Next'}
    </button>
  )
  return (
    <StepFrame
      inPage stepKey={step} dir={dir} position={{ n: COUNTED_STEPS.indexOf(step) + 1, of: COUNTED_STEPS.length }} L={L}
      title={heading.title} badge={heading.badge} note={step === 'more' ? `${a.name.trim()} is registered. ${heading.note}` : heading.note}
      onBack={step === 'account' ? onLeave : step === 'more' ? undefined : back} onNext={() => void next()} error={error}
      footer={step === 'more' && created ? (
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" disabled={busy} onClick={() => finish(created)} className={`${BTN_OUTLINE} !min-h-[54px] !text-[17px]`}>Skip</button>
          {main}
        </div>
      ) : main}
    >
      {continued && (
        <SavedStrip text="The details are saved." action={created ? 'Another person' : 'Start again'} onAction={startAgain} />
      )}
      {step === 'account' && <div className="space-y-4"><AccountStep a={a} set={set} self={false} L={L} /></div>}
      {step === 'place' && <PlaceStep a={a} set={set} self={false} L={L} />}
      {step === 'delivery' && <DeliveryStep a={a} set={set} self={false} L={L} />}
      {step === 'more' && created && <MoreStep a={a} set={set} self={false} farmerId={created.id} onBusy={countUpload} L={L} />}
    </StepFrame>
  )
}
