import { createHmac, timingSafeEqual } from 'crypto'
import { getSessionSecret } from '@/lib/session'
import { isSignupOtpRequired } from '@/lib/signupOtpFlag'

// Phone verification at sign-up. /api/otp/verify (purpose 'signup') hands back
// a short-lived pass proving "this browser just read the WhatsApp code sent to
// this number"; the register route refuses to create the account without it.
//
// Stateless on purpose: an HMAC over phone + surface + expiry, keyed on
// SESSION_SECRET, so the register route needs no extra table or lookup. Replay
// inside the window is harmless — the pass can only create the account for the
// number it names, and once that account exists the register route says 409.

/** Sign-up surfaces that verify the phone. Aggregator and rider don't yet. */
export const SIGNUP_OTP_USER_TYPES = ['consumer', 'farmer'] as const
export type SignupOtpUserType = (typeof SIGNUP_OTP_USER_TYPES)[number]

export function isSignupOtpUserType(v: unknown): v is SignupOtpUserType {
  return typeof v === 'string' && (SIGNUP_OTP_USER_TYPES as readonly string[]).includes(v)
}

/** Long enough to fill in a name and password after verifying, short enough to be useless later. */
export const SIGNUP_TOKEN_TTL_MS = 15 * 60 * 1000

function sign(phone: string, userType: SignupOtpUserType, exp: number): string {
  return createHmac('sha256', getSessionSecret())
    .update(`signup:${userType}:${phone}:${exp}`)
    .digest('base64url')
}

export function createSignupToken(phone: string, userType: SignupOtpUserType, now = Date.now()): string {
  const exp = now + SIGNUP_TOKEN_TTL_MS
  return `${exp}.${sign(phone, userType, exp)}`
}

export function verifySignupToken(
  token: unknown,
  phone: string,
  userType: SignupOtpUserType,
  now = Date.now(),
): boolean {
  if (typeof token !== 'string') return false
  const dot = token.indexOf('.')
  if (dot <= 0) return false
  const exp = Number(token.slice(0, dot))
  if (!Number.isSafeInteger(exp) || exp < now) return false
  let expected: string
  try {
    expected = sign(phone, userType, exp)
  } catch {
    return false // SESSION_SECRET missing — fail closed
  }
  const a = Buffer.from(expected)
  const b = Buffer.from(token.slice(dot + 1))
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * The native Android app (android/, HttpURLConnection) identifies itself as
 * "Dalvik/x.y.z (Linux; U; Android …)" — no browser sends that. The app has no
 * OTP screen yet, and the decision (2026-10-01) was to leave it signing up
 * without one rather than break in-app sign-up. This is a soft exemption, not
 * security: anyone can send that header.
 */
export function isAndroidAppRequest(userAgent: string | null | undefined): boolean {
  return /^Dalvik\//.test(userAgent ?? '')
}

/**
 * The register routes' gate. Returns null when the sign-up may proceed, or the
 * error to show. Exemption for the Android app applies to the buyer surface
 * only — that is the only sign-up the app has.
 */
export function signupOtpError(args: {
  token: unknown
  phone: string
  userType: SignupOtpUserType
  userAgent: string | null | undefined
  now?: number
}): string | null {
  if (!isSignupOtpRequired()) return null
  if (args.userType === 'consumer' && isAndroidAppRequest(args.userAgent)) return null
  if (verifySignupToken(args.token, args.phone, args.userType, args.now)) return null
  return 'Please verify your phone number with the WhatsApp code first.'
}
