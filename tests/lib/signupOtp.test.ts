import { describe, it, expect, afterEach } from 'vitest'
import {
  createSignupToken,
  verifySignupToken,
  isAndroidAppRequest,
  isSignupOtpUserType,
  signupOtpError,
  SIGNUP_TOKEN_TTL_MS,
} from '@/lib/signupOtp'
import { isSignupOtpRequired } from '@/lib/signupOtpFlag'

// WhatsApp phone verification at sign-up. The register routes trust nothing
// but this pass, so these pin down exactly what it does and doesn't unlock.

const PHONE = '9876543210'
const BROWSER_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/128 Mobile Safari/537.36'
const APP_UA = 'Dalvik/2.1.0 (Linux; U; Android 14; Pixel 7 Build/UQ1A)'

const realFlag = process.env.NEXT_PUBLIC_SIGNUP_OTP
afterEach(() => {
  if (realFlag === undefined) delete process.env.NEXT_PUBLIC_SIGNUP_OTP
  else process.env.NEXT_PUBLIC_SIGNUP_OTP = realFlag
})

describe('signup token', () => {
  // USE: the happy path — verify on WhatsApp, then create the account.
  it('verifies for the same phone and surface', () => {
    const t = createSignupToken(PHONE, 'consumer')
    expect(verifySignupToken(t, PHONE, 'consumer')).toBe(true)
  })

  // USE: a pass for MY number must not create an account on someone else's.
  it('is bound to the phone', () => {
    const t = createSignupToken(PHONE, 'consumer')
    expect(verifySignupToken(t, '9876543211', 'consumer')).toBe(false)
  })

  // USE: a buyer pass must not open a farmer sign-up (separate surfaces).
  it('is bound to the surface', () => {
    const t = createSignupToken(PHONE, 'consumer')
    expect(verifySignupToken(t, PHONE, 'farmer')).toBe(false)
  })

  it('expires after the TTL', () => {
    const now = 1_800_000_000_000
    const t = createSignupToken(PHONE, 'farmer', now)
    expect(verifySignupToken(t, PHONE, 'farmer', now + SIGNUP_TOKEN_TTL_MS - 1)).toBe(true)
    expect(verifySignupToken(t, PHONE, 'farmer', now + SIGNUP_TOKEN_TTL_MS + 1)).toBe(false)
  })

  // USE: moving the expiry forward breaks the signature.
  it('rejects a tampered expiry', () => {
    const now = 1_800_000_000_000
    const t = createSignupToken(PHONE, 'farmer', now)
    const forged = `${now + 10 * SIGNUP_TOKEN_TTL_MS}.${t.split('.')[1]}`
    expect(verifySignupToken(forged, PHONE, 'farmer', now)).toBe(false)
  })

  it('rejects junk', () => {
    for (const bad of [undefined, null, '', '.', 'abc', '123', 123, '999999999999999.x']) {
      expect(verifySignupToken(bad, PHONE, 'farmer')).toBe(false)
    }
  })
})

describe('isAndroidAppRequest', () => {
  it('matches the native app, not a browser', () => {
    expect(isAndroidAppRequest(APP_UA)).toBe(true)
    expect(isAndroidAppRequest(BROWSER_UA)).toBe(false)
    expect(isAndroidAppRequest(null)).toBe(false)
  })
})

describe('isSignupOtpUserType', () => {
  // Aggregator and rider sign-up are deliberately not covered yet.
  it('covers buyer and farmer only', () => {
    expect(isSignupOtpUserType('consumer')).toBe(true)
    expect(isSignupOtpUserType('farmer')).toBe(true)
    expect(isSignupOtpUserType('aggregator')).toBe(false)
    expect(isSignupOtpUserType('rider')).toBe(false)
  })
})

describe('signupOtpError (the register-route gate)', () => {
  // USE: with the switch off nothing changes — this is how it ships until the
  // yff_login_otp template is approved.
  it('lets everything through while the switch is off', () => {
    delete process.env.NEXT_PUBLIC_SIGNUP_OTP
    expect(isSignupOtpRequired()).toBe(false)
    expect(signupOtpError({ token: undefined, phone: PHONE, userType: 'farmer', userAgent: BROWSER_UA })).toBeNull()
  })

  it('requires a valid pass from the website once on', () => {
    process.env.NEXT_PUBLIC_SIGNUP_OTP = '1'
    expect(signupOtpError({ token: undefined, phone: PHONE, userType: 'consumer', userAgent: BROWSER_UA })).not.toBeNull()
    const t = createSignupToken(PHONE, 'consumer')
    expect(signupOtpError({ token: t, phone: PHONE, userType: 'consumer', userAgent: BROWSER_UA })).toBeNull()
  })

  // USE: decision 2026-10-01 — the Android app has no OTP screen and keeps
  // signing buyers up without one. Only the buyer surface is exempt.
  it('exempts the Android app for buyers only', () => {
    process.env.NEXT_PUBLIC_SIGNUP_OTP = '1'
    expect(signupOtpError({ token: undefined, phone: PHONE, userType: 'consumer', userAgent: APP_UA })).toBeNull()
    expect(signupOtpError({ token: undefined, phone: PHONE, userType: 'farmer', userAgent: APP_UA })).not.toBeNull()
  })
})
