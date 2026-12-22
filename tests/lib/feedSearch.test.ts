import { describe, it, expect } from 'vitest'
import { searchFeed, suggestSearches, type FeedSearchable } from '@/lib/feedSearch'

const t = (of: string, en: string, te: string) => ({ name: { v: 2, of, en, te } })
const items: (FeedSearchable & { id: string })[] = [
  { id: 'coco1', name: 'Coconut oil - Edible', variety: 'East coast tall', translations: t('Coconut oil - Edible', 'Edible coconut oil', 'తినుబండారాల కొబ్బరి నూనె') },
  { id: 'coco2', name: 'Kobbari Noone', variety: 'Yeddu Ganuga Noone', translations: t('Kobbari Noone', 'Coconut oil', 'కొబ్బరి నూనె') },
  { id: 'sesame', name: 'Nuvvulu Nooni', translations: t('Nuvvulu Nooni', 'Sesame oil', 'నువ్వుల నూనె') },
  { id: 'plain', name: 'Verusenaga nooni' }, // no translation stored yet
  { id: 'neem', name: 'Hand rolled Neem Incense/Agarbatti (Pack of 10 sticks).', variety: 'Chemical and toxin free. Natural herbs, roots & essential oils.' },
  { id: 'sage', name: 'Hand rolled Sage Incense/Agarbatti (Pack of 10 sticks).', variety: 'Natural herbs & essential oils. Long-lasting fragrance.' },
  { id: 'boiled', name: 'Boiled rice' },
  { id: 'sona', name: 'Rice', variety: 'Sona Masoori', description: 'Grown beside our tomatoes' },
  { id: 'bar', name: 'Sesame with Nuts Energy Bar- No Sugar No Jaggery' },
  { id: 'jag', name: 'Bellam', translations: t('Bellam', 'Jaggery', 'బెల్లం') },
  { id: 'melon', name: 'Watermelon', variety: 'Kiran' },
  { id: 'korra', name: 'Korralu', translations: t('Korralu', 'Foxtail millet', 'కొర్రలు') },
  { id: 'tom', name: 'Tomato' },
]
const ids = (q: string, from = items) => searchFeed(from, q).map((i) => i.id)
const OILS = ['coco1', 'coco2', 'sesame', 'plain']

describe('searchFeed: a word shows every product of that kind (owner, 2026-12-22)', () => {
  it('oil, oils, noone, నూనె and నూనెలు are the same oils — no incense, no boiled rice', () => {
    for (const q of ['oil', 'oils', ' OILS ', 'noone', 'నూనె', 'నూనెలు']) expect(ids(q), q).toEqual(OILS)
  })
  it('incense is still found by its own name, and by its description when no name matches', () => {
    expect(ids('incense')).toEqual(['neem', 'sage'])
    expect(ids('Incense sticks')).toEqual(['neem', 'sage'])
    expect(ids('fragrance')).toEqual(['sage'])
  })
  it('"coconut oil" is the coconut oils only, in either language', () => {
    expect(ids('coconut oil')).toEqual(['coco1', 'coco2'])
    expect(ids('కొబ్బరి నూనె')).toEqual(['coco1', 'coco2'])
  })
  it('names in both languages, plurals, part words and a short variety work', () => {
    expect(ids('tomatoes')).toEqual(['tom'])
    expect(ids('టమా')).toEqual(['tom'])
    expect(ids('melon')).toEqual(['melon'])
    expect(ids('sona masoori rice')).toEqual(['sona'])
  })
  it('a member of a kind means only itself; the kind has them all', () => {
    expect(ids('korralu')).toEqual(['korra'])
    expect(ids('millets')).toEqual(['korra'])
  })
  it('"No Jaggery" is not jaggery', () => {
    expect(ids('jaggery')).toEqual(['jag'])
  })
  it('a blank search keeps everything; nonsense finds nothing', () => {
    expect(ids('  ')).toHaveLength(items.length)
    expect(ids('zzzz')).toEqual([])
  })
})

describe('suggestSearches: words only', () => {
  it('"oi" → Oils first, then each oil once', () => {
    expect(suggestSearches(items, 'oi', 'en')).toEqual(['Oils', 'Coconut oil', 'Sesame oil'])
    expect(suggestSearches(items, 'oils', 'en')).toEqual(['Oils', 'Coconut oil', 'Sesame oil', 'Verusenaga nooni'])
  })
  it('Telugu buyers get Telugu words', () => {
    expect(suggestSearches(items, 'oil', 'te').slice(0, 2)).toEqual(['నూనెలు', 'కొబ్బరి నూనె'])
  })
  it('pack sizes are cut off, and a variety is suggested when it is what matched', () => {
    expect(suggestSearches(items, 'neem', 'en')).toEqual(['Hand rolled Neem Incense'])
    expect(suggestSearches(items, 'sona', 'en')).toEqual(['Sona Masoori'])
  })
  it('every suggestion finds something when tapped', () => {
    for (const q of ['oi', 'in', 'ri', 'co', 'నూ', 'sesame', 'wat', 'kiran']) for (const lang of ['en', 'te'] as const) {
      for (const s of suggestSearches(items, q, lang)) expect(ids(s), `${q} → ${s}`).not.toEqual([])
    }
  })
  it('weights are not part of a suggestion', () => {
    expect(suggestSearches([{ name: 'Dark Forest Honey 500g' }], 'dark', 'en')).toEqual(['Dark Forest Honey'])
  })
  it('nothing under 2 letters, and at most the limit', () => {
    expect(suggestSearches(items, 'o', 'en')).toEqual([])
    expect(suggestSearches(items, 'oil', 'en', 2)).toHaveLength(2)
  })
})
