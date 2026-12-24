import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { visitLink } from '@/lib/farmerContact'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

// Found while redesigning the farmer pages (2026-12-24).
describe('farmer profile', () => {
  it('visit link carries the country code, and is absent without a number', () => {
    expect(visitLink('98765 43210', 'Ramu', 'Hello {name}!')).toBe('https://wa.me/919876543210?text=Hello%20Ramu!')
    expect(visitLink('+91 9876543210', 'Ramu', 'x')).toBe('https://wa.me/919876543210?text=x')
    expect(visitLink(undefined, 'Ramu', 'x')).toBeNull()
    expect(visitLink('12345', 'Ramu', 'x')).toBeNull()
  })
  it('"Notify me" saves under the farmer and reports a failed save', () => {
    const tab = src('src/components/farmer/tabs/ProduceTab.tsx')
    expect(tab).not.toMatch(/farmerId=\{item\.id\}/)
    expect(tab).toMatch(/if \(failed\) setError/)
  })
  it('the quality tab claims no test the farmer did not enter', () => {
    const q = src('src/components/farmer/tabs/QualityTab.tsx').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(q).not.toMatch(/ANGRAU|npkBalance|tx\.results|lastSoilTest/)
  })
  it('a missing start year is not counted from year zero', () => {
    expect(src('src/components/farmer/TrustStrip.tsx')).toMatch(/farming_since_year \?/)
  })
})
