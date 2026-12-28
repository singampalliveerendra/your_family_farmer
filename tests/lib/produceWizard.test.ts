import { describe, it, expect } from 'vitest'
import { firstFailingStep, firstWizardStep, nextWizardStep, prevWizardStep, wizardPosition, wizardSteps, WIZARD_STEP_TITLE } from '@/lib/produceWizard'
import { PRODUCE_CATALOG, catalogFor, catalogLabelTe, searchCatalog } from '@/lib/produceCatalog'

// The Add-produce screens (farmers' complaint 2026-12-15; photo required then, optional since 2026-12-28, and
// one optional "+ Add" screen chosen 2026-12-16).

describe('produce wizard steps', () => {
  it('farmer: must-fill first, then the optional screen, then Check', () => {
    expect(wizardSteps({ isAggregator: false })).toEqual(['what', 'photo', 'price', 'stock', 'delivery', 'extras', 'review'])
  })
  it('aggregator: "Who grew it?" right after the produce', () => {
    expect(wizardSteps({ isAggregator: true })).toEqual(['what', 'grower', 'photo', 'price', 'stock', 'delivery', 'extras', 'review'])
  })
  it('new produce starts at the start; an edit opens on Check', () => {
    expect(firstWizardStep(false)).toBe('what')
    expect(firstWizardStep(true)).toBe('review')
  })
  it('next / back walk the list and stop at the ends', () => {
    const s = wizardSteps({ isAggregator: false })
    expect(nextWizardStep(s, 'what')).toBe('photo')
    expect(nextWizardStep(s, 'review')).toBe('review')
    expect(prevWizardStep(s, 'photo')).toBe('what')
    expect(prevWizardStep(s, 'what')).toBeNull()
    expect(wizardPosition(s, 'price')).toEqual({ n: 3, of: 7 })
  })
  it('Publish goes to the FIRST unfinished screen', () => {
    const s = wizardSteps({ isAggregator: false })
    const bad = new Set(['delivery', 'photo'])
    expect(firstFailingStep(s, (x) => (bad.has(x) ? `no ${x}` : null))).toEqual({ step: 'photo', error: 'no photo' })
    expect(firstFailingStep(s, () => null)).toBeNull()
  })
  it('every screen has an English and Telugu question', () => {
    for (const t of Object.values(WIZARD_STEP_TITLE)) {
      expect(t.en.length).toBeGreaterThan(0)
      expect(t.te.length).toBeGreaterThan(0)
    }
  })
})

describe('produce picture grid', () => {
  it('every crop has a Telugu name, an icon and a positive shelf life', () => {
    for (const c of PRODUCE_CATALOG) {
      expect(catalogLabelTe(c), c.name).not.toBe(c.name)
      expect(c.emoji.length).toBeGreaterThan(0)
      expect(c.shelfLifeDays).toBeGreaterThan(0)
    }
    expect(new Set(PRODUCE_CATALOG.map((c) => c.name)).size).toBe(PRODUCE_CATALOG.length)
  })
  it('hard-to-weigh fruit sells per piece (decision 2026-12-14)', () => {
    for (const n of ['Papaya', 'Pomegranate', 'Coconut', 'Watermelon']) expect(catalogFor(n)?.unit).toBe('piece')
  })
  it('finds crops in English or Telugu', () => {
    expect(catalogFor('tomato')?.name).toBe('Tomato')
    expect(catalogFor('టమాటా')?.name).toBe('Tomato')
    expect(searchCatalog('gourd').map((c) => c.name)).toEqual(['Bottle gourd', 'Bitter gourd', 'Ridge gourd'])
    expect(searchCatalog('వంకాయ').map((c) => c.name)).toEqual(['Brinjal'])
    expect(searchCatalog('')).toHaveLength(PRODUCE_CATALOG.length)
    expect(catalogFor('dragon fruit')).toBeNull()
  })
})
