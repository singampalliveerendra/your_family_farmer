/* The Terms of use (Google Play: accepted before anyone posts).
 *
 * New accounts accept at sign-up. Someone who joined earlier accepts once,
 * before their next review (buyers) or product (sellers). The date is kept with
 * the account; this phone remembers it too, so it does not ask twice. */

const key = (who: string) => `yff_terms_ok:${who}`

/** `who` is 'buyer', or the seller's id: one phone may hold several accounts. */
export function termsRemembered(who: string): boolean {
  try { return localStorage.getItem(key(who)) === '1' } catch { return false }
}

export function rememberTerms(who: string): void {
  try { localStorage.setItem(key(who), '1') } catch { /* asked again next time */ }
}

/** What the server answers when a review comes without the terms accepted. */
export const TERMS_CODE = 'terms_needed'
export const TERMS_NEEDED = 'Please accept the Terms of use first. If you do not see them, close and open the app again.'
