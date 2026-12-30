import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const flat = (s: string) => s.replace(/\s+/g, ' ')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const f = join(dir, n)
    if (statSync(f).isDirectory()) return sources(f)
    return /\.tsx?$/.test(n) ? [f] : []
  })
}

/* Google Play compares the policy with what the app does, so the policy must
 * name every outside company the app talks to. */
describe('the privacy policy matches the app', () => {
  const policy = flat(read('src/app/privacy/PrivacyContent.tsx'))
  const code = sources(join(process.cwd(), 'src')).map((f) => readFileSync(f, 'utf8')).join('\n')

  it.each([
    ['photon.komoot.io', 'Photon'],
    ['tile.openstreetmap.org', 'OpenStreetMap'],
    ['api.cashfree.com', 'Cashfree'],
    ['graph.facebook.com', 'WhatsApp'],
    ['generativelanguage.googleapis.com', 'Gemini'],
  ])('%s is used, so the policy names %s', (host, name) => {
    expect(code).toContain(host)
    expect(policy).toContain(name)
  })

  it('explains location for buyers and farmers, and the install count', () => {
    for (const t of ['not in your account', 'approximate point (about 1 km)', 'App installs']) expect(policy).toContain(t)
  })

  it('says product photos and order records stay after deletion, on both pages', () => {
    expect(policy).toContain('old product entries with their photos')
    expect(read('src/app/delete-account/DeleteAccountContent.tsx')).toContain('old product entries and their photos')
  })
})

describe('reviewer phone numbers stay private', () => {
  it.each(['scripts/produce-reviews-phone-lockdown.sql', 'scripts/staging-schema.sql'])('%s grants no private column', (file) => {
    const grant = read(file).match(/GRANT SELECT \(([^)]*)\)\s+ON public\.produce_reviews/)
    expect(grant).not.toBeNull()
    for (const c of ['reviewer_phone', 'consumer_id', 'order_id']) expect(grant![1]).not.toContain(c)
  })

  it('the farmer page asks only for columns the browser may read', () => {
    const granted = read('scripts/produce-reviews-phone-lockdown.sql').match(/GRANT SELECT \(([^)]*)\)/)![1].split(',').map((c) => c.trim())
    const asked = read('src/app/farmer/[slug]/page.tsx').match(/from\('produce_reviews'\)\s*\.select\('([^']*)'\)/)![1].split(',').map((c) => c.trim())
    expect(asked.filter((c) => !granted.includes(c))).toEqual([])
  })
})
