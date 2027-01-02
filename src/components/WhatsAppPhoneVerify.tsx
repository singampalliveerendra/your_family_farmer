'use client'

import { useEffect, useState } from 'react'
import { useLang } from '@/lib/LanguageContext'

// "Send code on WhatsApp → enter it" step shown under the phone field on the
// buyer and farmer sign-up forms, only while NEXT_PUBLIC_SIGNUP_OTP is on.
// On success it hands the parent the signupToken that the register route
// requires. Render it with key={phone}: a new number remounts it, which starts
// the step over — and the parent only honours a pass for the number it named.

type Props = {
  /** 10-digit number from the parent's phone field. */
  phone: string
  userType: 'consumer' | 'farmer'
  verified: boolean
  onVerified: (signupToken: string) => void
}

const RESEND_AFTER_S = 30

export default function WhatsAppPhoneVerify({ phone, userType, verified, onVerified }: Props) {
  const { L } = useLang()
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  if (verified) {
    return (
      <p className="text-xs font-semibold text-green-700 bg-green-50 border border-green-100 rounded-xl px-3 py-2">
        ✓ {L('Phone number verified on WhatsApp', 'ఫోన్ నంబర్ WhatsApp లో ధృవీకరించబడింది')}
      </p>
    )
  }

  const phoneOk = phone.length === 10

  const send = async () => {
    if (!phoneOk || busy || wait > 0) return
    setBusy(true)
    setError('')
    const res = await fetch('/api/otp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, userType, purpose: 'signup' }),
    }).catch(() => null)
    setBusy(false)
    if (!res) { setError(L('Network error. Please try again.', 'నెట్‌వర్క్ లోపం. మళ్ళీ ప్రయత్నించండి.')); return }
    const json = await res.json().catch(() => ({}))
    if (!res.ok) { setError(json?.error ?? L('Could not send the code.', 'కోడ్ పంపలేకపోయాం.')); return }
    setSent(true)
    setCode('')
    setWait(RESEND_AFTER_S)
  }

  const verify = async () => {
    if (code.length !== 6 || busy) return
    setBusy(true)
    setError('')
    const res = await fetch('/api/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, userType, otp: code, purpose: 'signup' }),
    }).catch(() => null)
    setBusy(false)
    if (!res) { setError(L('Network error. Please try again.', 'నెట్‌వర్క్ లోపం. మళ్ళీ ప్రయత్నించండి.')); return }
    const json = await res.json().catch(() => ({}))
    if (!res.ok || !json?.signupToken) {
      setError(json?.error ?? L('Incorrect code, try again.', 'తప్పు కోడ్, మళ్ళీ ప్రయత్నించండి.'))
      return
    }
    onVerified(String(json.signupToken))
  }

  return (
    <div className="bg-gray-50 border border-gray-100 rounded-xl p-3 space-y-2">
      {!sent ? (
        <>
          <p className="text-[11px] text-gray-600 leading-snug">
            {L('We will send a 6-digit code to this number on WhatsApp to confirm it is yours.',
               'ఈ నంబర్ మీదేనని నిర్ధారించడానికి WhatsApp లో 6 అంకెల కోడ్ పంపుతాం.')}
          </p>
          <button
            type="button"
            onClick={send}
            disabled={!phoneOk || busy}
            className="w-full bg-white border border-green-600 text-green-700 font-bold py-2.5 rounded-xl text-sm disabled:opacity-50"
          >
            {busy ? L('Sending…', 'పంపుతోంది…') : L('Send code on WhatsApp', 'WhatsApp లో కోడ్ పంపండి')}
          </button>
        </>
      ) : (
        <>
          <p className="text-[11px] text-gray-600 leading-snug">
            {L(`Enter the 6-digit code sent to +91 ${phone} on WhatsApp.`,
               `+91 ${phone} కు WhatsApp లో పంపిన 6 అంకెల కోడ్ నమోదు చేయండి.`)}
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); verify() } }}
              placeholder="123456"
              className="flex-1 min-w-0 border border-gray-200 rounded-xl px-4 py-2.5 text-base tracking-widest focus:border-green-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={verify}
              disabled={code.length !== 6 || busy}
              className="bg-green-700 text-white font-bold px-4 rounded-xl text-sm disabled:opacity-50"
            >
              {busy ? '…' : L('Verify', 'ధృవీకరించు')}
            </button>
          </div>
          <button
            type="button"
            onClick={send}
            disabled={wait > 0 || busy}
            className="text-xs text-green-700 font-semibold underline disabled:text-gray-400 disabled:no-underline"
          >
            {wait > 0
              ? L(`Resend code in ${wait}s`, `${wait} సెకన్లలో మళ్ళీ పంపండి`)
              : L('Resend code', 'కోడ్ మళ్ళీ పంపండి')}
          </button>
        </>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  )
}
