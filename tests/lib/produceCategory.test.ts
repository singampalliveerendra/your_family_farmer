import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { inCategory, shownCategory } from '@/lib/produceCategory'

const t = (of: string, en: string, te: string) => ({ name: { v: 2, of, en, te } })
const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')

describe('Oils & Ghee category (owner, 2026-12-22)', () => {
  it('finds the oils and ghee that were saved as Other, in either language', () => {
    for (const p of [
      { name: 'Coconut oil - Edible', category: 'other' },
      { name: 'Kobbari Noone', category: 'other', translations: t('Kobbari Noone', 'Coconut oil', 'కొబ్బరి నూనె') },
      { name: 'Verusenaga nooni', category: null },
      { name: 'A2 Desi Cow ghee', category: 'other' },
      { name: 'ఆవు నెయ్యి', category: 'other' },
      { name: 'Anything', category: 'oils' },
    ]) {
      expect(inCategory(p, 'oils'), p.name).toBe(true)
      expect(inCategory(p, 'other'), p.name).toBe(false)
      expect(inCategory(p, 'fruits'), p.name).toBe(false)
    }
  })
  it('leaves out hair oil, soap and incense made with oil, and pain oil', () => {
    for (const p of [
      { name: 'Kesh Arogya Herbal Hair Oil (100ml)', category: 'other' },
      { name: 'Herbal soap', variety: 'coconut oil', category: 'other' },
      { name: 'Neem Incense/Agarbatti', variety: 'Natural herbs, roots & essential oils', category: 'other' },
      { name: 'Sanjeevini', variety: 'pain reliever oil', category: 'other' },
    ]) {
      expect(inCategory(p, 'oils'), p.name).toBe(false)
      expect(inCategory(p, 'other'), p.name).toBe(true)
    }
  })
  it('a category the seller picked stands, and a missing one is still guessed', () => {
    expect(shownCategory({ name: 'Oil seeds', category: 'grains' })).toBe('grains')
    expect(inCategory({ name: 'Mango' }, 'fruits')).toBe(true)
    expect(inCategory({ name: 'Mango' }, 'oils')).toBe(false)
  })
  it('sellers and moderators can pick it', () => {
    expect(src('src/app/farmer/dashboard/page.tsx')).toMatch(/<option value="oils">/)
    expect(src('src/app/moderator/listings/ListingForm.tsx')).toMatch(/v: 'oils'/)
  })
  it('the Android app, which has no such filter, still gets them under Other', () => {
    expect(src('src/app/api/produce/search/route.ts')).toMatch(/category === 'other' && shownCategory\(p\) === 'oils'/)
  })
})
