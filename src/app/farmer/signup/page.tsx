'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { SignupTerms } from '@/components/TermsParts'
import { rememberTerms } from '@/lib/terms'
import LanguageToggle from '@/components/LanguageToggle'
import { useLang } from '@/lib/LanguageContext'
import WhatsAppPhoneVerify from '@/components/WhatsAppPhoneVerify'
import { isSignupOtpRequired } from '@/lib/signupOtpFlag'
import BackButton from '@/components/BackButton'

export default function FarmerSignupPage() {
  const { L } = useLang()
  const router = useRouter()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // WhatsApp phone verification (only while NEXT_PUBLIC_SIGNUP_OTP is on).
  const otpRequired = isSignupOtpRequired()
  // The pass names the number it was issued for; editing the phone voids it.
  const [otpPass, setOtpPass] = useState<{ phone: string; token: string } | null>(null)

  // Prefill the phone when arriving from the login page's "no account" prompt.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get('phone')
    if (p) setPhone(p.replace(/\D/g, '').slice(0, 10))
  }, [])

  const digits = phone.replace(/\D/g, '').slice(-10)
  const signupToken = otpPass && otpPass.phone === digits ? otpPass.token : null
  const phoneVerified = !otpRequired || !!signupToken
  const canSubmit = name.trim().length > 0 && digits.length === 10 && password.length >= 6 && phoneVerified

  const handleSubmit = async () => {
    if (!canSubmit || loading) return
    setLoading(true)
    setError('')
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ name: name.trim(), phone: digits, password, signupToken }),
    }).catch(() => null)
    setLoading(false)
    if (!res) { setError(L('Network error. Please try again.', 'నెట్‌వర్క్ లోపం. మళ్ళీ ప్రయత్నించండి.')); return }
    const json = await res.json().catch(() => ({}))
    if (!res.ok) { setError(json?.error ?? L('Could not create account.', 'ఖాతా సృష్టించలేకపోయాం.')); return }
    localStorage.setItem('yff_farmer_id', json.farmerId)
    localStorage.setItem('yff_farmer_slug', json.farmerSlug)
    // They agreed under the button. If this is lost on a bad network, the first
    // "Add product" asks once.
    void fetch('/api/terms', { method: 'POST', credentials: 'same-origin', keepalive: true })
      .then((r) => { if (r.ok) rememberTerms(json.farmerId) })
      .catch(() => null)
    router.replace('/farmer/dashboard')
  }

  return (
    <main className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
      <div className="absolute top-4 left-4">
        <BackButton fallback="/home" tone="light" />
      </div>
      <div className="absolute top-4 right-4">
        <LanguageToggle variant="light" />
      </div>

      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <Link href="/consumer" className="inline-flex flex-col items-center">
            <div className="w-16 h-16 bg-green-700 rounded-2xl flex items-center justify-center mb-3">
              <span className="text-white font-black text-lg">YFF</span>
            </div>
          </Link>
          <h1 className="text-2xl font-extrabold text-gray-900">
            {L('Farmer Signup', 'రైతు సైన్ అప్')}
          </h1>
          <p className="text-gray-500 text-sm mt-1">
            {L('Create your account', 'మీ ఖాతా సృష్టించండి')}
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-4">
          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">
              {L('Your name', 'మీ పేరు')}
            </label>
            <input
              type="text"
              placeholder={L('Your full name', 'మీ పూర్తి పేరు')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              className="w-full border border-gray-200 rounded-xl px-4 py-3 text-base focus:border-green-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">
              {L('Phone Number', 'ఫోన్ నంబర్')}
            </label>
            <div className="flex gap-2">
              <span className="flex items-center px-3 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-600 font-medium whitespace-nowrap">
                +91
              </span>
              <input
                type="tel"
                inputMode="numeric"
                placeholder="9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                maxLength={10}
                className="flex-1 border border-gray-200 rounded-xl px-4 py-3 text-base focus:border-green-500 focus:outline-none"
              />
            </div>
            {otpRequired && (
              <div className="mt-2">
                <WhatsAppPhoneVerify
                  phone={digits}
                  userType="farmer"
                  key={digits}
                  verified={!!signupToken}
                  onVerified={(token) => setOtpPass({ phone: digits, token })}
                />
              </div>
            )}
          </div>

          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">
              {L('Password', 'పాస్‌వర్డ్')}
            </label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                placeholder={L('At least 6 characters', 'కనీసం 6 అక్షరాలు')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
                className="w-full border border-gray-200 rounded-xl px-4 py-3 pr-12 text-base focus:border-green-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-medium px-1"
              >
                {showPass ? L('Hide', 'దాచు') : L('Show', 'చూపు')}
              </button>
            </div>
            <p className="text-[11px] text-gray-500 mt-1">{L('Minimum 6 characters', 'కనీసం 6 అక్షరాలు')}</p>
          </div>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">{error}</p>
          )}

          <button
            onClick={handleSubmit}
            disabled={loading || !canSubmit}
            className="w-full bg-green-700 text-white font-bold py-4 rounded-xl text-base disabled:opacity-50 active:bg-green-800 transition-colors"
          >
            {loading ? L('Creating account…', 'ఖాతా సృష్టిస్తోంది…') : L('Create account', 'ఖాతా సృష్టించండి')}
          </button>
          <SignupTerms className="text-gray-600" />

          <div className="text-xs text-gray-600 text-center pt-1">
            {L('Already have an account?', 'ఇప్పటికే ఖాతా ఉందా?')}{' '}
            <Link href="/farmer/login" className="text-green-700 font-bold underline">
              {L('Log in', 'లాగిన్')}
            </Link>
          </div>

          {/* The only route to aggregator registration. Without it the page is
              reachable only by typing the URL, and someone who collects produce
              from other farmers would sign up as a farmer and have nowhere to
              name the grower. */}
          <div className="text-xs text-gray-600 text-center border-t border-gray-100 pt-3">
            {L('Do you collect produce from other farmers?', 'ఇతర రైతుల నుండి పంటలు సేకరిస్తారా?')}{' '}
            <Link href="/aggregator/signup" className="text-green-700 font-bold underline whitespace-nowrap">
              🤝 {L('Sign up as an aggregator', 'సమీకరణదారుగా నమోదు చేసుకోండి')}
            </Link>
          </div>
        </div>

        <p className="text-center text-xs text-gray-400 mt-6">
          <Link href="/consumer" className="text-green-700 underline">
            {L('Browse harvests instead', 'కోతలు బ్రౌజ్ చేయండి')}
          </Link>
        </p>
      </div>
    </main>
  )
}
