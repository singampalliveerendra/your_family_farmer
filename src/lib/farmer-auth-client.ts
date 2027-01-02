'use client'

// Client-side farmer auth. The ONLY source of truth for "am I logged in" is the
// HTTP-only `yff_farmer` cookie, which lives on the server. localStorage holds
// a copy of the farmer id purely so pages can query Supabase without a
// round-trip — it is a cache, not a credential.
//
// Those two can drift: the cookie expires (or gets cleared by the browser)
// while localStorage keeps the id forever. That drift is what showed the farmer
// a working dashboard whose every action answered "Please log in." Both entry
// points below close it — `requireFarmerSession()` on page load, `farmerFetch()`
// on every write — by sending the farmer to the login page instead of leaving
// them on a screen where nothing works.

const ID_KEY = 'yff_farmer_id'
const SLUG_KEY = 'yff_farmer_slug'

/** Thrown by `farmerFetch` when the server rejected us with a 401. A redirect
 *  to the login page is already under way; callers should just bail out. */
export class FarmerSessionExpiredError extends Error {
  constructor() {
    super('Farmer session expired')
    this.name = 'FarmerSessionExpiredError'
  }
}

export function isFarmerSessionExpired(e: unknown): boolean {
  return e instanceof FarmerSessionExpiredError
}

export function clearFarmerLocalSession(): void {
  localStorage.removeItem(ID_KEY)
  localStorage.removeItem(SLUG_KEY)
}

// Two parallel requests can both 401. Redirect once.
let redirecting = false

/**
 * Which login page to bounce to. The session cookie is already gone by the time
 * we get here, so the account type can't be looked up — the URL is the only
 * signal left. Anyone under /aggregator is an aggregator; everyone else goes to
 * the farmer login, which offers a one-tap hop to the aggregator login if the
 * account turns out to be the other kind.
 */
function loginPathForCurrentPage(): string {
  return window.location.pathname.startsWith('/aggregator')
    ? '/aggregator/login'
    : '/farmer/login'
}

export function goToFarmerLogin(reason: 'expired' | 'required' = 'expired'): void {
  if (redirecting) return
  redirecting = true
  clearFarmerLocalSession()
  const next = window.location.pathname + window.location.search
  const qs = new URLSearchParams({ reason, next })
  const loginPath = loginPathForCurrentPage()
  // location.replace, not router.replace: a hard load drops the stale in-memory
  // state of the page we're leaving, and keeps the dead page out of history.
  window.location.replace(`${loginPath}?${qs.toString()}`)
}

/** What the cookie check (/api/auth/me) came back with. */
export type FarmerCookieCheck =
  | { kind: 'network-error' }
  | { kind: 'server-error' }
  | { kind: 'ok'; farmer: { id: string; slug?: string | null } | null }

/** What the page should do about it. */
export type SessionDecision =
  | { do: 'use'; id: string }
  | { do: 'reseed'; id: string; slug: string | null }
  | { do: 'login'; reason: 'expired' | 'required' }

/**
 * The cookie decides, not localStorage, so a farmer whose browser evicted
 * localStorage but kept the cookie stays logged in, and one whose cookie died
 * gets sent to login instead of a dashboard that 401s on every tap.
 *
 * On a network or server failure we keep the cached id rather than logging the
 * farmer out: dropping someone on flaky 4G is worse than letting them read a
 * page whose writes would 401 anyway (and `farmerFetch` catches that).
 */
export function sessionDecision(cachedId: string | null, check: FarmerCookieCheck): SessionDecision {
  if (check.kind !== 'ok') {
    return cachedId ? { do: 'use', id: cachedId } : { do: 'login', reason: 'required' }
  }
  const farmer = check.farmer
  if (!farmer?.id) return { do: 'login', reason: cachedId ? 'expired' : 'required' }
  if (farmer.id !== cachedId) return { do: 'reseed', id: farmer.id, slug: farmer.slug ?? null }
  return { do: 'use', id: farmer.id }
}

async function checkFarmerCookie(): Promise<FarmerCookieCheck> {
  let res: Response
  try {
    res = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' })
  } catch {
    return { kind: 'network-error' }
  }
  if (!res.ok) return { kind: 'server-error' }
  const json = await res.json().catch(() => ({}))
  return { kind: 'ok', farmer: (json?.farmer ?? null) as { id: string; slug?: string | null } | null }
}

/** Keep the cached copy of the signed-in seller in step with the cookie. */
export function rememberFarmer(id: string, slug?: string | null): void {
  if (localStorage.getItem(ID_KEY) !== id) localStorage.setItem(ID_KEY, id)
  if (slug && localStorage.getItem(SLUG_KEY) !== slug) localStorage.setItem(SLUG_KEY, slug)
}

/**
 * Resolve the logged-in farmer id, verified against the session cookie.
 * Redirects to the login page and resolves to null when there is no session.
 *
 * With an id already cached (every visit after the first), the page does NOT
 * wait for the check: it gets the cached id at once and the cookie is checked
 * alongside the page's own requests. Waiting for it used to add a full server
 * round trip before every farmer and aggregator page could start loading. A
 * dead cookie still lands on the login page, a moment later instead of first.
 * A cookie for a DIFFERENT seller (one phone can hold a farmer and an
 * aggregator account) re-seeds the cache and reloads, so nothing is shown for
 * the wrong account beyond that moment.
 */
export async function requireFarmerSession(): Promise<string | null> {
  const cachedId = localStorage.getItem(ID_KEY)

  if (cachedId) {
    void checkFarmerCookie().then((check) => {
      const d = sessionDecision(cachedId, check)
      if (d.do === 'login') goToFarmerLogin(d.reason)
      else if (d.do === 'reseed') {
        rememberFarmer(d.id, d.slug)
        window.location.reload()
      }
    })
    return cachedId
  }

  const d = sessionDecision(null, await checkFarmerCookie())
  if (d.do === 'login') {
    goToFarmerLogin(d.reason)
    return null
  }
  if (d.do === 'reseed') rememberFarmer(d.id, d.slug)
  return d.id
}

/**
 * fetch() for farmer-authenticated endpoints. Always sends the session cookie,
 * never serves the response from cache, and turns a 401 into a login redirect
 * instead of an alert the farmer can't act on.
 */
export async function farmerFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(input, { ...init, credentials: 'same-origin', cache: 'no-store' })
  if (res.status === 401) {
    // No cached id means they were never signed in on this phone, not "expired".
    goToFarmerLogin(localStorage.getItem(ID_KEY) ? 'expired' : 'required')
    throw new FarmerSessionExpiredError()
  }
  return res
}
