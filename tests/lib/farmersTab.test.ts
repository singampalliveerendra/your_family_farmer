import { describe, it, expect } from 'vitest'
import { rankFarmers, pickGrowText, type FarmerCard } from '@/lib/farmersTab'

const f = (id: string, extra: Partial<FarmerCard> = {}): FarmerCard => ({
  id, slug: id, name: id, village: null, district: null, photo_url: null,
  account_type: 'farmer', rating_avg: null, follower_count: 0, listing_count: 0, ...extra,
})

describe('rankFarmers', () => {
  it('puts followed farmers in their own list', () => {
    const r = rankFarmers([f('a'), f('b'), f('c')], ['b'], null)
    expect(r.following.map((x) => x.id)).toEqual(['b'])
    expect(r.others.map((x) => x.id)).toEqual(['a', 'c'])
  })

  it('without a location, most-followed first', () => {
    const r = rankFarmers([f('a', { follower_count: 1 }), f('b', { follower_count: 5 }), f('c', { follower_count: 1, listing_count: 3 })], [], null)
    expect(r.others.map((x) => x.id)).toEqual(['b', 'c', 'a'])
    expect(r.others[0].distanceKm).toBeNull()
  })

  it('with a location, nearest first and unknown places last', () => {
    const origin = { lat: 16.8, lng: 81.5 }
    const r = rankFarmers([
      f('far', { lat: 17.7, lng: 83.3 }),
      f('nowhere', { follower_count: 99 }),
      f('near', { lat: 16.81, lng: 81.51 }),
    ], [], origin)
    expect(r.others.map((x) => x.id)).toEqual(['near', 'far', 'nowhere'])
    expect(r.others[0].distanceKm).toBeLessThan(2)
  })
})

describe('pickGrowText', () => {
  it('prefers the produce "How we grow", tidying whitespace', () => {
    expect(pickGrowText({ produce: '  No  chemicals.\n Cow dung only. ', story: 'x', isAggregator: false }))
      .toEqual({ grow_text: 'No chemicals. Cow dung only.', grow_copy: null, grow_source: 'produce' })
  })

  it('falls back to "How we aggregate" for an aggregator, then the story', () => {
    expect(pickGrowText({ produce: ' ', aggregate: 'We collect from 20 farms', story: 'x', isAggregator: true }).grow_source).toBe('aggregate')
    expect(pickGrowText({ aggregate: 'ignored for a farmer', story: 'My farm', isAggregator: false }))
      .toEqual({ grow_text: 'My farm', grow_copy: null, grow_source: 'story' })
  })

  it('carries the English / Telugu copy of whichever text it picked (2026-12-05)', () => {
    const copy = { en: 'Cow dung only', te: 'ఆవు పేడ మాత్రమే' }
    expect(pickGrowText({ produce: 'Cow dung only', produceCopy: copy, story: 'x', storyCopy: { en: 'y', te: 'z' }, isAggregator: false }).grow_copy).toEqual(copy)
    expect(pickGrowText({ story: 'నా పొలం', storyCopy: { en: ' My  farm ', te: 'నా పొలం' }, isAggregator: false }).grow_copy).toEqual({ en: 'My farm', te: 'నా పొలం' })
    expect(pickGrowText({ aggregate: 'We collect', aggregateCopy: { en: 'We collect', te: 'సేకరిస్తాము' }, isAggregator: true }).grow_copy?.te).toBe('సేకరిస్తాము')
    expect(pickGrowText({ story: 'x', storyCopy: { en: '', te: '' }, isAggregator: false }).grow_copy).toBeNull()
  })

  it('is empty when the farmer wrote nothing', () => {
    expect(pickGrowText({ isAggregator: false })).toEqual({ grow_text: null, grow_copy: null, grow_source: null })
  })
})
