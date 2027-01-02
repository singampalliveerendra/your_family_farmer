'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { clearBuyerView, writeBuyerView, type SellerRole } from '@/lib/buyerView'
import { rememberTerms } from '@/lib/terms'

export type Consumer = { id: string; name: string | null; phone: string }

type AuthState =
  | { status: 'loading'; consumer: null }
  | { status: 'authenticated'; consumer: Consumer }
  | { status: 'anonymous'; consumer: null }

type LoginPayload = { phone: string; password: string }
// signupToken: the WhatsApp phone-verification pass, required by the register
// route only while NEXT_PUBLIC_SIGNUP_OTP is on.
type RegisterPayload = { name: string; phone: string; password: string; signupToken?: string }
type AuthResult =
  | { ok: true }
  | { ok: false; error: string; suspended?: boolean; suspendedReason?: string | null; notRegistered?: boolean }

type ConsumerAuthContextValue = {
  state: AuthState
  consumer: Consumer | null
  /**
   * The moderator's reason when this account has been suspended, or null.
   * Surfaced so the header can show a highlighted suspension banner.
   */
  suspendedReason: string | null
  /** Dismiss the suspension banner (does not un-suspend the account). */
  dismissSuspension: () => void
  /**
   * Run `action` immediately when authenticated; otherwise open the auth modal
   * and run `action` after a successful login or registration.
   */
  requireAuth: (action: () => void) => void
  login: (payload: LoginPayload) => Promise<AuthResult>
  register: (payload: RegisterPayload) => Promise<AuthResult>
  logout: () => Promise<void>
  /**
   * Sign a logged-in FARMER or AGGREGATOR into the buyer side, so they can
   * order from other farmers and see their own listings as a buyer sees them.
   * Their seller session is untouched — this is a switch, not a swap.
   */
  enterBuyerMode: () => Promise<AuthResult>
  openAuth: () => void
  closeAuth: () => void
}

const STORAGE_KEY = 'yff_consumer_v2'
// Suspension reason is persisted separately so the banner survives the reload
// that follows the server clearing the session cookie on a suspended account.
const SUSPEND_KEY = 'yff_consumer_suspended'
const AUTH_EVENT = 'yff:consumer-auth-change'

const ConsumerAuthContext = createContext<ConsumerAuthContextValue | null>(null)

// Modal is loaded only when first opened, keeping the initial consumer page light
const AuthModal = dynamic(() => import('@/components/consumer/AuthModal'), { ssr: false, loading: AuthModalLoading })

/* On slow 4G the box takes a few seconds to arrive the first time; without this
 * the buyer taps Cart or Log in and nothing seems to happen (2026-12-23). */
function AuthModalLoading() {
  return (
    <div data-auth-loading className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/50">
      <div className="w-full sm:max-w-md h-[420px] bg-gg-surface rounded-t-[28px] sm:rounded-[28px] flex items-center justify-center">
        <span className="w-9 h-9 rounded-full border-[3px] border-gg-line border-t-gg-primary animate-spin" />
      </div>
    </div>
  )
}

function readCachedConsumer(): Consumer | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && parsed.id && parsed.phone) return parsed as Consumer
    return null
  } catch {
    return null
  }
}

function writeCachedConsumer(c: Consumer | null) {
  if (typeof window === 'undefined') return
  if (c) localStorage.setItem(STORAGE_KEY, JSON.stringify(c))
  else localStorage.removeItem(STORAGE_KEY)
  window.dispatchEvent(new Event(AUTH_EVENT))
}

function readSuspendedReason(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return localStorage.getItem(SUSPEND_KEY) || null
  } catch {
    return null
  }
}

function writeSuspendedReason(reason: string | null) {
  if (typeof window === 'undefined') return
  if (reason) localStorage.setItem(SUSPEND_KEY, reason)
  else localStorage.removeItem(SUSPEND_KEY)
}

/**
 * Forget the cached buyer profile from outside the provider's own flows.
 *
 * The farmer dashboard needs it: farmer logout drops a borrowed buyer session
 * server-side, and this is what stops the shop from rendering that seller as a
 * signed-in buyer until the next revalidation. Dispatching through
 * `writeCachedConsumer` means any mounted provider re-syncs immediately.
 */
export function clearCachedConsumer(): void {
  writeCachedConsumer(null)
}

export function ConsumerAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', consumer: null })
  const [suspendedReason, setSuspendedReason] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const pendingAction = useRef<(() => void) | null>(null)

  // Hydrate from cache instantly, then revalidate against the server cookie
  useEffect(() => {
    const cached = readCachedConsumer()
    if (cached) setState({ status: 'authenticated', consumer: cached })
    // Show any previously-stored suspension reason immediately on reload.
    setSuspendedReason(readSuspendedReason())

    let cancelled = false
    fetch('/api/consumer/me', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return
        const c: Consumer | null = json?.consumer ?? null
        if (c) {
          writeCachedConsumer(c)
          writeSuspendedReason(null)
          setSuspendedReason(null)
          setState({ status: 'authenticated', consumer: c })
        } else {
          writeCachedConsumer(null)
          if (json?.suspended) {
            const reason = (json.suspendedReason as string | null)?.trim()
              || 'Your account has been suspended. Please contact support.'
            writeSuspendedReason(reason)
            setSuspendedReason(reason)
          }
          setState({ status: 'anonymous', consumer: null })
        }
      })
      .catch(() => {
        if (cancelled) return
        if (!cached) setState({ status: 'anonymous', consumer: null })
      })

    const sync = () => {
      const next = readCachedConsumer()
      setState(next
        ? { status: 'authenticated', consumer: next }
        : { status: 'anonymous', consumer: null })
    }
    window.addEventListener(AUTH_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      cancelled = true
      window.removeEventListener(AUTH_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const handleAuthSuccess = useCallback((consumer: Consumer) => {
    writeCachedConsumer(consumer)
    writeSuspendedReason(null)
    setSuspendedReason(null)
    setState({ status: 'authenticated', consumer })
    setModalOpen(false)
    const action = pendingAction.current
    pendingAction.current = null
    if (action) {
      // Run on next tick so the modal can finish closing first
      setTimeout(action, 0)
    }
  }, [])

  const login = useCallback(async ({ phone, password }: LoginPayload): Promise<AuthResult> => {
    const r = await fetch('/api/consumer/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ phone, password }),
    })
    const json = await r.json().catch(() => ({}))
    if (!r.ok || !json?.ok || !json?.consumer) {
      if (json?.suspended) {
        return {
          ok: false,
          error: json?.error ?? 'Login failed.',
          suspended: true,
          suspendedReason: (json.suspendedReason as string | null) ?? null,
        }
      }
      return { ok: false, error: json?.error ?? 'Login failed.', notRegistered: json?.notRegistered === true }
    }
    handleAuthSuccess(json.consumer)
    return { ok: true }
  }, [handleAuthSuccess])

  const register = useCallback(async (payload: RegisterPayload): Promise<AuthResult> => {
    const r = await fetch('/api/consumer/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      // The sign-up form says so under its button (SignupTerms).
      body: JSON.stringify({ ...payload, accept_terms: true }),
    })
    const json = await r.json().catch(() => ({}))
    if (!r.ok || !json?.ok || !json?.consumer) {
      return { ok: false, error: json?.error ?? 'Sign-up failed.' }
    }
    rememberTerms('buyer')
    handleAuthSuccess(json.consumer)
    return { ok: true }
  }, [handleAuthSuccess])

  const enterBuyerMode = useCallback(async (): Promise<AuthResult> => {
    const r = await fetch('/api/farmer/buyer-session', {
      method: 'POST',
      credentials: 'same-origin',
    })
    const json = await r.json().catch(() => ({}))
    if (!r.ok || !json?.ok || !json?.consumer) {
      return {
        ok: false,
        error: json?.error ?? 'Could not open buyer view.',
        suspended: json?.suspended === true,
        suspendedReason: (json?.suspendedReason as string | null) ?? null,
      }
    }
    // The API sets the marker cookie too; writing it here as well means the bar
    // is already correct on the very first paint after the client-side push,
    // before any response cookie has been read back.
    writeBuyerView((json.role as SellerRole) ?? 'farmer')
    handleAuthSuccess(json.consumer)
    return { ok: true }
  }, [handleAuthSuccess])

  const logout = useCallback(async () => {
    await fetch('/api/consumer/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => null)
    writeCachedConsumer(null)
    // Signing out of the buyer account ends the buyer view with it — otherwise
    // the amber bar would keep offering a way back from a shop they are no
    // longer signed into. The seller session is a different cookie and stays.
    clearBuyerView()
    setState({ status: 'anonymous', consumer: null })
  }, [])

  const requireAuth = useCallback((action: () => void) => {
    if (state.status === 'authenticated') {
      action()
      return
    }
    pendingAction.current = action
    setModalOpen(true)
  }, [state.status])

  const dismissSuspension = useCallback(() => {
    writeSuspendedReason(null)
    setSuspendedReason(null)
  }, [])

  const openAuth = useCallback(() => setModalOpen(true), [])
  const closeAuth = useCallback(() => {
    pendingAction.current = null
    setModalOpen(false)
  }, [])

  return (
    <ConsumerAuthContext.Provider
      value={{
        state,
        consumer: state.consumer,
        suspendedReason,
        dismissSuspension,
        requireAuth,
        login,
        register,
        logout,
        enterBuyerMode,
        openAuth,
        closeAuth,
      }}
    >
      {children}
      {modalOpen && <AuthModal />}
    </ConsumerAuthContext.Provider>
  )
}

export function useConsumerAuth(): ConsumerAuthContextValue {
  const ctx = useContext(ConsumerAuthContext)
  if (!ctx) throw new Error('useConsumerAuth must be used inside <ConsumerAuthProvider>')
  return ctx
}
