import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Owner, 2026-12-22: with English chosen, every refresh showed Telugu for a
// moment, because the server's HTML is always the default language.
const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')
const layout = src('src/app/layout.tsx')
const script = layout.match(/`(try\{if\(localStorage[\s\S]*?)`/)?.[1] ?? ''

function runScript(saved: string | null | Error) {
  const classes = new Set<string>()
  let later: (() => void) | null = null
  const doc = { documentElement: { classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) } } }
  const storage = { getItem: () => { if (saved instanceof Error) throw saved; return saved } }
  new Function('document', 'localStorage', 'setTimeout', script)(doc, storage, (fn: () => void) => { later = fn })
  return { classes, later: later as (() => void) | null }
}

describe('no Telugu flash for a buyer who chose English', () => {
  it('holds the words back only when English was chosen', () => {
    expect(runScript('en').classes.has('lang-wait')).toBe(true)
    expect(runScript('te').classes.size).toBe(0)
    expect(runScript(null).classes.size).toBe(0)
  })
  it('blocked storage does not break the page', () => {
    expect(() => runScript(new Error('blocked'))).not.toThrow()
  })
  it('the words show anyway if the app never loads', () => {
    const r = runScript('en')
    r.later?.()
    expect(r.classes.size).toBe(0)
  })
  it('runs before the page content, and the provider lifts it once English is on screen', () => {
    expect(layout.indexOf("localStorage.getItem('yff_lang')")).toBeLessThan(layout.indexOf('<LanguageProvider>'))
    expect(src('src/lib/LanguageContext.tsx')).toMatch(/useLayoutEffect\(\(\) => \{\s*if \(lang === 'en'\) document\.documentElement\.classList\.remove\('lang-wait'\)/)
    expect(src('src/app/globals.css')).toMatch(/html\.lang-wait/)
  })
})
