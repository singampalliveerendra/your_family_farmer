'use client'

import { useEffect, useState } from 'react'
import BrandLogo from '@/components/BrandLogo'
import { CART_INPUT, CART_LABEL, CartAlert } from '@/components/consumer/CartParts'
import { SignupTerms } from '@/components/TermsParts'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import ForgotPasswordModal from '@/components/ForgotPasswordModal'
import { useLang } from '@/lib/LanguageContext'
import WhatsAppPhoneVerify from '@/components/WhatsAppPhoneVerify'
import { isSignupOtpRequired } from '@/lib/signupOtpFlag'

type Mode = 'login' | 'register'

const FIELD = CART_INPUT.replace('min-h-[46px]', 'min-h-[52px]').replace('bg-gg-surface ', 'bg-white ').replace('px-3 py-2', 'px-4 py-2').replace('text-[15px]', 'text-[16px]')

export default function AuthModal() {
  const { L } = useLang()
  const { closeAuth, login, register } = useConsumerAuth()
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // Set when login is blocked because the account is suspended — rendered as a
  // highlighted banner (the moderator's reason) instead of a plain error line.
  const [suspended, setSuspended] = useState<{ reason: string | null } | null>(null)
  const [showForgot, setShowForgot] = useState(false)
  // WhatsApp phone verification on Sign up (only while NEXT_PUBLIC_SIGNUP_OTP is on).
  const otpRequired = isSignupOtpRequired()
  // The pass names the number it was issued for; editing the phone voids it.
  const [otpPass, setOtpPass] = useState<{ phone: string; token: string } | null>(null)

  // Lock body scroll while modal is open
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  const phoneDigits = phone.replace(/\D/g, '').slice(-10)
  const isPhoneValid = phoneDigits.length === 10
  const isPasswordValid = password.length >= 6
  const isNameValid = mode === 'login' ? true : name.trim().length > 0
  const signupToken = otpPass && otpPass.phone === phoneDigits ? otpPass.token : null
  const isPhoneVerified = mode === 'login' || !otpRequired || !!signupToken
  const canSubmit = !loading && isPhoneValid && isPasswordValid && isNameValid && isPhoneVerified

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setLoading(true)
    setError('')
    setSuspended(null)
    const result = mode === 'login'
      ? await login({ phone: phoneDigits, password })
      : await register({ name: name.trim(), phone: phoneDigits, password, signupToken: signupToken ?? undefined })
    setLoading(false)
    if (!result.ok) {
      if (result.suspended) setSuspended({ reason: result.suspendedReason ?? null })
      else if (result.notRegistered) {
        // Number isn't registered — move them to Sign up (name/phone/password
        // are kept) and show the prompt there instead of a credential error.
        setMode('register')
        setError(result.error)
      }
      else setError(result.error)
    }
    // On success the provider closes the modal and re-runs the queued action
  }

  const switchTo = (next: Mode) => { setMode(next); setError(''); setSuspended(null) }

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-title"
      onClick={closeAuth}
    >
      <div
        className="w-full sm:max-w-md bg-gg-surface rounded-t-[28px] sm:rounded-[28px] shadow-xl max-h-[92dvh] overflow-y-auto pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-gg-surface px-5 pt-4 pb-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0"><BrandLogo variant="light" /></div>
          <button
            type="button"
            onClick={closeAuth}
            aria-label={L('Close', 'మూసివేయి')}
            className="w-11 h-11 -mr-1.5 rounded-full flex items-center justify-center text-gg-primary active:bg-gg-surface-mid flex-shrink-0"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>

        <div className="px-5 pt-2">
          <h2 id="auth-title" className="gg-serif text-[24px] font-bold text-gg-primary leading-tight">
            {mode === 'login' ? L('Welcome back', 'మళ్ళీ స్వాగతం') : L('Create account', 'ఖాతా సృష్టించండి')}
          </h2>
          <p className="text-[14px] text-gg-muted mt-1 leading-snug">
            {mode === 'login'
              ? L('Log in to order and track your orders.', 'ఆర్డర్ చేయడానికి, మీ ఆర్డర్లు చూడటానికి లాగిన్ అవ్వండి.')
              : L('Know your farmer. Order fresh food.', 'మీ రైతును తెలుసుకోండి. తాజా ఆహారం ఆర్డర్ చేయండి.')}
          </p>
          <div className="mt-4 grid grid-cols-2 bg-gg-surface-mid rounded-full p-1 text-[14px] font-bold">
            {(['login', 'register'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => switchTo(m)}
                className={`min-h-[42px] rounded-full transition-colors ${
                  mode === m ? 'bg-gg-primary text-white' : 'text-gg-muted'
                }`}
              >
                {m === 'login' ? L('Log in', 'లాగిన్') : L('Sign up', 'సైన్ అప్')}
              </button>
            ))}
          </div>
        </div>

        <form className="px-5 pt-4 pb-6 space-y-4" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className={CART_LABEL}>
                {L('Your name', 'మీ పేరు')}
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={L('Ramu', 'రాము')}
                maxLength={80}
                className={FIELD}
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-phone" className={CART_LABEL}>
              {L('Phone number', 'ఫోన్ నంబర్')}
            </label>
            <div className="flex items-stretch gap-2">
              <span className="flex items-center px-3.5 bg-gg-sage border border-gg-line rounded-xl text-[15px] text-gg-primary font-semibold">
                +91
              </span>
              <input
                id="auth-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="98765 43210"
                className={`flex-1 min-w-0 ${FIELD.replace('w-full ', '')}`}
              />
            </div>
            {mode === 'register' && otpRequired && (
              <div className="mt-2">
                <WhatsAppPhoneVerify
                  phone={phoneDigits}
                  userType="consumer"
                  key={phoneDigits}
                  verified={!!signupToken}
                  onVerified={(token) => setOtpPass({ phone: phoneDigits, token })}
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="auth-password" className={CART_LABEL}>
              {L('Password', 'పాస్‌వర్డ్')}
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPw ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={128}
                className={`${FIELD} pr-20`}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-1 inset-y-1 px-3 rounded-lg text-[13px] text-gg-primary font-semibold"
              >
                {showPw ? L('Hide', 'దాచు') : L('Show', 'చూపు')}
              </button>
            </div>
            {mode === 'register' && (
              <p className="text-[12px] text-gg-muted mt-1.5">
                {L('Minimum 6 characters', 'కనీసం 6 అక్షరాలు')}
              </p>
            )}
            {mode === 'login' && (
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => setShowForgot(true)}
                  className="min-h-[40px] text-[14px] text-gg-primary font-semibold underline underline-offset-2"
                >
                  {L('Forgot Password?', 'పాస్‌వర్డ్ మర్చిపోయారా?')}
                </button>
              </div>
            )}
          </div>

          {suspended ? (
            <div role="alert" className="bg-red-700 text-white rounded-2xl px-4 py-3">
              <p className="text-[14px] font-bold leading-tight">
                {L('Account suspended', 'ఖాతా నిలిపివేయబడింది')}
              </p>
              {suspended.reason && (
                <p className="text-[14px] leading-snug mt-1 break-words">{suspended.reason}</p>
              )}
              <p className="text-[13px] leading-snug mt-1.5">
                {L('Please contact support.', 'దయచేసి సపోర్ట్‌ను సంప్రదించండి.')}
              </p>
            </div>
          ) : error ? (
            <CartAlert>{error}</CartAlert>
          ) : null}

          <button
            type="submit"
            disabled={!canSubmit}
            className={`w-full min-h-[52px] font-bold rounded-xl text-[16px] ${
              canSubmit ? 'bg-gg-primary text-white active:bg-gg-primary-2' : 'bg-gg-surface-mid text-gg-muted'
            }`}
          >
            {loading
              ? (mode === 'login'
                  ? L('Logging in...', 'లాగిన్ అవుతోంది...')
                  : L('Creating account...', 'ఖాతా సృష్టిస్తోంది...'))
              : (mode === 'login' ? L('Log in', 'లాగిన్') : L('Create account', 'ఖాతా సృష్టించండి'))}
          </button>
          {mode === 'register' && <SignupTerms className="text-gg-muted" />}

          <p className="text-[14px] text-gg-muted text-center">
            {mode === 'login' ? L('New here?', 'కొత్తవారా?') : L('Already have an account?', 'ఖాతా ఉందా?')}{' '}
            <button
              type="button"
              onClick={() => switchTo(mode === 'login' ? 'register' : 'login')}
              className="min-h-[40px] px-1 font-bold text-gg-primary underline underline-offset-2"
            >
              {mode === 'login' ? L('Create an account', 'ఖాతా సృష్టించండి') : L('Log in here', 'ఇక్కడ లాగిన్ అవ్వండి')}
            </button>
          </p>
        </form>
      </div>

      {showForgot && (
        <ForgotPasswordModal
          userType="consumer"
          initialPhone={phone}
          onClose={() => setShowForgot(false)}
          onResetComplete={() => setShowForgot(false)}
        />
      )}
    </div>
  )
}
