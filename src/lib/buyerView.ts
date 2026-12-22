/* Buyer view — a seller browsing the shop as one of their own customers.
 *
 * A farmer (or aggregator) has two things to do on the buyer side: order from
 * OTHER farmers, and look at their own listings the way a buyer sees them.
 * Neither is possible from the dashboard, and making them sign up a second
 * time under a second password to do it is the kind of friction that ends with
 * a phone call instead of an order.
 *
 * So the switch mints a buyer session from the seller session
 * (`/api/farmer/buyer-session`) and drops this marker cookie. The marker is
 * deliberately NOT the credential — the credential is the HTTP-only
 * `yff_consumer` cookie the API sets, exactly the one a normal buyer login
 * would set. This cookie only answers "did they get here through the switch",
 * which is what lets the buyer pages offer a one-tap way back to the dashboard
 * and what lets farmer logout take the borrowed buyer session down with it.
 *
 * A cookie rather than localStorage because the server reads it too (logout),
 * and readable by JS on purpose: the buyer bar has to render on first paint,
 * without a round-trip, on a 4G phone.
 */

export const BUYER_VIEW_COOKIE = 'yff_buyer_view'

/** Which dashboard the switch was made from — the two seller surfaces. */
export type SellerRole = 'farmer' | 'aggregator'

const MAX_AGE_SECONDS = 30 * 24 * 60 * 60 // matches the session cookies' 30 days

export function parseBuyerView(raw: string | null | undefined): SellerRole | null {
  return raw === 'farmer' || raw === 'aggregator' ? raw : null
}

/** Where "back to my dashboard" goes. */
export function sellerDashboardPath(role: SellerRole): string {
  return role === 'aggregator' ? '/aggregator/dashboard' : '/farmer/dashboard'
}

/* ---- browser-only cookie access ---- */

export function writeBuyerView(role: SellerRole): void {
  if (typeof document === 'undefined') return
  document.cookie = `${BUYER_VIEW_COOKIE}=${role}; path=/; max-age=${MAX_AGE_SECONDS}; SameSite=Lax`
}

export function readBuyerView(): SellerRole | null {
  if (typeof document === 'undefined') return null
  const hit = document.cookie.match(new RegExp(`(?:^|; )${BUYER_VIEW_COOKIE}=([^;]*)`))
  return parseBuyerView(hit?.[1])
}

export function clearBuyerView(): void {
  if (typeof document === 'undefined') return
  document.cookie = `${BUYER_VIEW_COOKIE}=; path=/; max-age=0; SameSite=Lax`
}

/**
 * The OTHER sign-ins a seller's ⚙️ Settings offers under "Switch role" — the
 * seller-side twin of the consumer menu's list (client card 2026-09-25: the
 * consumer menu had it, the farmer dashboard did not, so a farmer had no way
 * across). "Shop as Consumer" is not in here: it is a buyer-session switch, not
 * a link, and it applies to both seller roles alike.
 *
 * The farmer login carries ?switch=1 because /farmer/login bounces anyone with a
 * live seller cookie to the dashboard — and an aggregator holds exactly that
 * cookie, so a bare link would look like the tap was ignored.
 */
export type SwitchTarget = { role: 'farmer' | 'aggregator' | 'rider'; href: string }

export function sellerSwitchTargets(current: SellerRole): SwitchTarget[] {
  const seller: SwitchTarget = current === 'aggregator'
    ? { role: 'farmer', href: '/farmer/login?switch=1' }
    : { role: 'aggregator', href: '/aggregator/login' }
  return [seller, { role: 'rider', href: '/rider' }]
}
