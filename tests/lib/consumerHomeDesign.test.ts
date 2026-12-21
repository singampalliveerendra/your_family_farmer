import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { METHOD_PILL, DEFAULT_METHOD_PILL } from '@/components/produce/ProduceTile'
import { METHOD_SHORT } from '@/lib/produceLabels'

// Buyer home in the Stitch design (owner, 2026-12-21).
const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')
const home = src('src/app/consumer/page.tsx')
// Comments stripped: the card's own notes may name what was removed.
const card = home
  .slice(home.indexOf('function ProduceCard('), home.indexOf('function ComingSoonCard('))
  .replace(/\/\/.*$/gm, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')

describe('home card: what the owner asked to remove', () => {
  it('no "Aggregator", "Delivers to you · transport" or "km away" text on the card', () => {
    expect(card).not.toMatch(/L\('Aggregator'/)
    expect(card).not.toMatch(/Delivers to you/)
    expect(card).not.toMatch(/formatDistance\(/)
    expect(card).not.toMatch(/L\('away'/)
  })

  it('still names the grower behind an aggregator, and still sends the transport charge to the cart', () => {
    expect(card).toMatch(/growerLine=\{isAggregator && sourceName/)
    expect(card).toMatch(/transportCharge: transport\.charge/)
  })

  it('the harvest clock is the green "fresh" line, not a chip', () => {
    expect(card).toMatch(/fresh=\{clockAt \? harvestClock\(clockAt, L\) : null\}/)
    expect(card).not.toMatch(/key: 'clock'/)
  })
})

describe('home layout', () => {
  it('small category chips sit right under Fresh from farms / Remote / Both, above the slider', () => {
    const filters = home.indexOf('FEED_LOCATION_FILTERS.map(')
    const chips = home.indexOf('<ProduceChipRow')
    const slider = home.indexOf('<HarvestSlider')
    expect(filters).toBeGreaterThan(-1)
    expect(chips).toBeGreaterThan(filters)
    expect(slider).toBeGreaterThan(chips)
  })

  it('the location lives in the header row, opening the location sheet', () => {
    expect(home).toMatch(/<GlobalNav activeTab="consumer" location=\{\{ name: consumerLocationName, onClick: \(\) => setShowLocationSheet\(true\) \}\} \/>/)
  })

  it('the switch labels never wrap onto two lines', () => {
    const sw = home.slice(home.indexOf('FEED_LOCATION_FILTERS.map('), home.indexOf('<ProduceChipRow'))
    expect(sw).toMatch(/whitespace-nowrap/)
  })
})

describe('method badge colours', () => {
  it('every farming method has a badge style, and unknown ones fall back to natural', () => {
    for (const m of Object.keys(METHOD_SHORT)) {
      expect(METHOD_PILL[m], `no badge style for "${m}"`).toBeTruthy()
    }
    expect(DEFAULT_METHOD_PILL).toBe(METHOD_PILL.natural)
  })
})
