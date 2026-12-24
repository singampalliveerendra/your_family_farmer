import type { Language } from './translations'
import type { SellerRole } from './buyerView'

/* The language someone sees before they have picked one (owner, 2026-12-24):
 * English for everybody, Telugu for farmers only.
 *
 * Who is a farmer: anyone on the farmer's own pages, and any phone a farmer is
 * signed in on, so the shop does not flip to English when they look at it. An
 * aggregator shares some /farmer/dashboard pages and still gets English, which
 * is why the signed-in account type is remembered.
 *
 * A tap on EN | తె always wins, on every page. */

/** The farmer's own pages. /farmer/[slug] is a farm's public page, for buyers. */
const FARMER_PAGES = /^\/(farmer\/(login|signup|dashboard|complaints)|home\/farmer)(\/|$)/

const SELLER_KEY = 'yff_seller_type'

export const pageLang = (pathname: string | null | undefined): Language =>
  FARMER_PAGES.test(pathname ?? '') ? 'te' : 'en'

export function defaultLang(pathname: string | null | undefined, seller: SellerRole | null): Language {
  if (seller) return seller === 'farmer' ? 'te' : 'en'
  return pageLang(pathname)
}

export function readSellerType(): SellerRole | null {
  try {
    const v = localStorage.getItem(SELLER_KEY)
    return v === 'farmer' || v === 'aggregator' ? v : null
  } catch { return null }
}

/** Set by the dashboard once it knows the account; null at log-out. */
export function writeSellerType(role: SellerRole | null): void {
  try {
    if (role) localStorage.setItem(SELLER_KEY, role)
    else localStorage.removeItem(SELLER_KEY)
  } catch { /* storage blocked: the page decides */ }
}

/** Runs before first paint (app/layout.tsx). The server's HTML is in the page's
 *  own language; when this person will read the other one, keep the words
 *  unpainted (CSS: .lang-wait) until LanguageProvider has switched them. If the
 *  app's script never arrives, they show anyway after 5 seconds. */
export const LANG_WAIT_SCRIPT = `try{var s=localStorage.getItem('yff_lang'),r=localStorage.getItem('${SELLER_KEY}'),p=${FARMER_PAGES}.test(location.pathname)?'te':'en',w=s==='en'||s==='te'?s:r==='farmer'?'te':r==='aggregator'?'en':p;if(w!==p){var h=document.documentElement;h.classList.add('lang-wait');setTimeout(function(){h.classList.remove('lang-wait')},5000)}}catch(e){}`
