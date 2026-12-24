import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LANG_WAIT_SCRIPT, defaultLang, pageLang } from '@/lib/defaultLang'

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')

type Saved = { lang?: string; seller?: string } | Error
function runScript(pathname: string, saved: Saved = {}) {
  const classes = new Set<string>()
  let later: (() => void) | null = null
  const doc = { documentElement: { classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) } } }
  const storage = {
    getItem: (k: string) => {
      if (saved instanceof Error) throw saved
      return (k === 'yff_lang' ? saved.lang : k === 'yff_seller_type' ? saved.seller : null) ?? null
    },
  }
  new Function('document', 'localStorage', 'setTimeout', 'location', LANG_WAIT_SCRIPT)(doc, storage, (fn: () => void) => { later = fn }, { pathname })
  return { classes, later: later as (() => void) | null }
}

// Owner, 2026-12-24: English by default, Telugu only for farmers.
describe('the language before anyone has picked one', () => {
  it.each(['/', '/home', '/consumer', '/consumer/cart', '/farmer/ramu-rao-a1b2c', '/region/godavari', '/home/aggregator', '/aggregator/login', '/aggregator/dashboard', '/rider/login', '/farmer/dashboards', null])(
    'English on %s', (p) => expect(defaultLang(p, null)).toBe('en'))
  it.each(['/farmer/login', '/farmer/signup', '/farmer/dashboard', '/farmer/dashboard/orders/1', '/farmer/complaints', '/home/farmer'])(
    'Telugu on %s', (p) => expect(defaultLang(p, null)).toBe('te'))
  it('a signed-in farmer keeps Telugu while looking at the shop', () => {
    expect(defaultLang('/consumer', 'farmer')).toBe('te')
  })
  it('an aggregator gets English on the orders page both share', () => {
    expect(defaultLang('/farmer/dashboard/orders', 'aggregator')).toBe('en')
  })
  it('the dashboard remembers who is signed in, and log-out forgets', () => {
    const d = src('src/app/farmer/dashboard/page.tsx')
    expect(d).toMatch(/writeSellerType\(isAgg \? 'aggregator' : 'farmer'\)/)
    expect(d).toMatch(/clearFarmerLocalSession\(\)\s+writeSellerType\(null\)/)
  })
})

// Owner, 2026-12-22: every refresh showed the other language for a moment,
// because the server's HTML is always in the page's default language.
describe('no flash of the other language', () => {
  it('holds the words back exactly when they are about to change', () => {
    for (const p of ['/consumer', '/farmer/login', '/farmer/dashboard/orders', '/farmer/ramu-rao']) {
      for (const seller of [undefined, 'farmer', 'aggregator'] as const) {
        for (const lang of [undefined, 'en', 'te', 'junk']) {
          const shown = lang === 'en' || lang === 'te' ? lang : defaultLang(p, seller ?? null)
          expect(runScript(p, { lang, seller }).classes.has('lang-wait'), `${p} ${seller} ${lang}`).toBe(shown !== pageLang(p))
        }
      }
    }
  })
  it('blocked storage does not break the page', () => {
    expect(() => runScript('/consumer', new Error('blocked'))).not.toThrow()
  })
  it('the words show anyway if the app never loads', () => {
    const r = runScript('/consumer', { lang: 'te' })
    r.later?.()
    expect(r.classes.size).toBe(0)
  })
  it('runs before the page content, and the provider lifts it', () => {
    const layout = src('src/app/layout.tsx')
    expect(layout.indexOf('__html: LANG_WAIT_SCRIPT')).toBeGreaterThan(0)
    expect(layout.indexOf('__html: LANG_WAIT_SCRIPT')).toBeLessThan(layout.indexOf('<LanguageProvider>'))
    expect(src('src/lib/LanguageContext.tsx')).toMatch(/if \(!ready\) return\s+document\.documentElement\.classList\.remove\('lang-wait'\)/)
    expect(src('src/app/globals.css')).toMatch(/html\.lang-wait/)
  })
})
