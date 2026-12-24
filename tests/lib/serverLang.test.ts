import { describe, it, expect } from 'vitest'
import type { NextRequest } from 'next/server'
import { reqLang, tr } from '@/lib/serverLang'

// The server half of src/lib/defaultLang.ts (owner, 2026-12-24): API routes word
// their errors from the yff_lang cookie the app writes. Without a usable cookie
// it is Telugu on the farmer's routes and English everywhere else.

const req = (value?: string, pathname = '/api/consumer/login') =>
  ({ cookies: { get: () => (value === undefined ? undefined : { value }) }, nextUrl: { pathname } }) as unknown as NextRequest

describe('reqLang', () => {
  it('no cookie: English, and Telugu on the farmer routes', () => {
    expect(reqLang(req())).toBe('en')
    expect(reqLang(req(undefined, '/api/farmer/listings'))).toBe('te')
  })
  it('the cookie wins on every route', () => {
    expect(reqLang(req('te'))).toBe('te')
    expect(reqLang(req('en', '/api/farmer/listings'))).toBe('en')
  })
  it('a junk cookie counts as none', () => {
    for (const v of ['', 'EN', 'english', 'te-IN', 'null', 'hi']) expect(reqLang(req(v))).toBe('en')
  })
})

describe('tr', () => {
  // Picks the Telugu side under te and the English side under en. This is the
  // server-side twin of the client's L() helper.
  it('picks the side matching the language', () => {
    expect(tr('te', 'Out of stock', 'స్టాక్ లేదు')).toBe('స్టాక్ లేదు')
    expect(tr('en', 'Out of stock', 'స్టాక్ లేదు')).toBe('Out of stock')
  })
})
