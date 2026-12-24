'use client'

import { createContext, useContext, useState, useLayoutEffect, ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { t, Language, TranslationKey } from './translations'
import { defaultLang, readSellerType } from './defaultLang'
import type { SellerRole } from './buyerView'

type LanguageContextType = {
  lang: Language
  setLang: (lang: Language) => void
  tx: typeof t.en
  bi: (key: TranslationKey) => string
  // Pick the active language from an explicit English/Telugu pair. Used to
  // convert inline bilingual UI (L('English', 'తెలుగు')) into text that actually
  // switches with the toggle, without fragile string-splitting.
  L: (en: string, te: string) => string
}

// Only applies outside a LanguageProvider. The real default is in defaultLang.ts:
// English, and Telugu for farmers.
const LanguageContext = createContext<LanguageContextType>({
  lang: 'en',
  setLang: () => {},
  tx: t.en,
  bi: (key) => t.en[key] ?? '',
  L: (en) => en,
})

// Mirror the language into a (non-HttpOnly) cookie so server routes — which
// have no access to localStorage — can return error messages in the user's
// chosen language. Travels with every request automatically.
function writeLangCookie(lang: Language) {
  if (typeof document === 'undefined') return
  document.cookie = `yff_lang=${lang}; path=/; max-age=31536000; SameSite=Lax`
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  // First render = the page's own default, the same as the server's HTML. What
  // this person picked, or that a farmer is signed in here, is only known in the
  // browser: the layout effect applies it before anything is painted, and the
  // `lang-wait` class (app/layout.tsx) covers the server's words until then.
  const pathname = usePathname()
  const [picked, setPicked] = useState<Language | null>(null)
  const [seller, setSeller] = useState<SellerRole | null>(null)
  const [ready, setReady] = useState(false)
  const lang = picked ?? defaultLang(pathname, seller)

  // Again on every page: signing in or out as a farmer changes the default.
  useLayoutEffect(() => {
    let saved: string | null = null
    try { saved = localStorage.getItem('yff_lang') } catch { /* storage blocked */ }
    if (saved === 'en' || saved === 'te') setPicked(saved)
    setSeller(readSellerType())
    setReady(true)
  }, [pathname])

  // Server routes answer in the language on screen, picked or not.
  useLayoutEffect(() => {
    if (!ready) return
    document.documentElement.classList.remove('lang-wait')
    writeLangCookie(lang)
  }, [ready, lang])

  const setLang = (next: Language) => {
    setPicked(next)
    try { localStorage.setItem('yff_lang', next) } catch { /* storage blocked */ }
  }

  const tx = t[lang]
  const bi = (key: TranslationKey) => (t[lang] as Record<string, string>)[key] ?? t.en[key] ?? ''
  const L = (en: string, te: string) => (lang === 'te' ? te : en)

  return (
    <LanguageContext.Provider value={{ lang, setLang, tx, bi, L }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLang() {
  return useContext(LanguageContext)
}
