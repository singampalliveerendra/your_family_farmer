import type { NextRequest } from 'next/server'

export type Lang = 'en' | 'te'

// Read the user's chosen language from the `yff_lang` cookie set by the client
// LanguageProvider. Lets API routes localise the error messages they return so
// the UI shows only one language at a time.
//
// No usable cookie (storage or cookies blocked, or a request before the app
// loaded): the same rule as the screen, src/lib/defaultLang.ts. Telugu for the
// farmer's own routes, English for everyone else.
export function reqLang(req: NextRequest): Lang {
  const saved = req.cookies.get('yff_lang')?.value
  if (saved === 'en' || saved === 'te') return saved
  return req.nextUrl?.pathname.startsWith('/api/farmer/') ? 'te' : 'en'
}

export function tr(lang: Lang, en: string, te: string): string {
  return lang === 'te' ? te : en
}
