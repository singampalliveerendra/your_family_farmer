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
    expect(card).toMatch(/addItem\(feedCartLine\(\{[\s\S]*?transport,/)
  })

  it('the harvest clock is the green "fresh" line, not a chip', () => {
    expect(card).toMatch(/fresh=\{clockAt \? harvestClock\(clockAt, L\) : null\}/)
    expect(card).not.toMatch(/key: 'clock'/)
  })
})

describe('home layout', () => {
  it('small category chips sit right under Fresh from farms / All products, above the slider', () => {
    const filters = home.indexOf('FEED_LOCATION_FILTERS.map(')
    const chips = home.indexOf('<ProduceChipRow')
    const slider = home.indexOf('<HarvestSlider')
    expect(filters).toBeGreaterThan(-1)
    expect(chips).toBeGreaterThan(filters)
    expect(slider).toBeGreaterThan(chips)
  })

  it('the location lives in the header row, opening the location sheet', () => {
    expect(home).toMatch(/<GlobalNav activeTab="consumer" hideOnScroll location=\{\{ name: consumerLocationName, onClick: \(\) => setShowLocationSheet\(true\) \}\} \/>/)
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

describe('owner changes, 2026-12-21 (second round)', () => {
  const nav = src('src/components/consumer/GlobalNav.tsx')
  const tile = src('src/components/produce/ProduceTile.tsx')
  const slider = src('src/components/consumer/HarvestSlider.tsx')

  it('Method filter has no Chemical option; an old restored Chemical pick falls back to All', () => {
    expect(home).not.toMatch(/<option value="chemical">/)
    expect(home).toMatch(/restored\?\.filters\.method === 'chemical' \? 'all'/)
  })
  it('no "Tap to change" in the header', () => {
    expect(nav).not.toMatch(/Tap to change/)
  })
  it('category chips carry a tiny photo, and every image file exists', () => {
    expect(home).toMatch(/img: CATEGORY_IMAGE\[chip\.key\]/)
    for (const k of ['vegetables', 'fruits', 'grains', 'oils', 'leafy', 'spices']) {
      expect(() => readFileSync(join(__dirname, '../..', `public/categories/${k}.webp`))).not.toThrow()
    }
  })
  it('the slider follows the Fresh from farms / All products switch', () => {
    expect(home).toMatch(/view: distanceFilter,/)
  })
  it('the welcome banner shows for every buyer and every filter, and its image exists', () => {
    const intro = home.slice(home.indexOf('const sliderIntro = useMemo('), home.indexOf('}, [harvestSlides, buyer, consumerLocationName, L])'))
    expect(intro).not.toMatch(/return null/)
    expect(home).toMatch(/<HarvestSlider \{\.\.\.harvestSlides\} intro=\{sliderIntro\} onAdd=\{addFromSlider\} \/>/)
    expect(() => readFileSync(join(__dirname, '../..', 'public/banners/fresh-local-farmers-en.webp'))).not.toThrow()
  })
  it('"Harvested today" is never baked in: shown only when a pick on the slider is from today', () => {
    expect(home).toMatch(/todayPill: pickedToday \?/)
  })
  it('banner has Explore farmers; slides, cards and both details pages use the 👨‍🌾 View profile pill', () => {
    expect(slider).toMatch(/href="\/consumer\/farmers"/)
    expect(slider).toMatch(/href=\{`\/farmer\/\$\{farmer\.slug\}`\}/)
    for (const f of [slider, tile, src('src/components/consumer/ProductDetail.tsx')]) {
      expect(f).toMatch(/<ViewProfilePill\b/)
    }
    expect(src('src/components/produce/ViewProfilePill.tsx')).toMatch(/👨‍🌾/)
  })
})

describe('header background (owner, 2026-12-21)', () => {
  it('the farm drawing sits behind the buyer header, and the file exists', () => {
    expect(src('src/components/consumer/GlobalNav.tsx')).toMatch(/bg-\[url\('\/banners\/header-green\.webp'\)\]/)
    expect(() => readFileSync(join(__dirname, '../..', 'public/banners/header-green.webp'))).not.toThrow()
  })
})

describe('owner changes, 2026-12-21 (fourth round)', () => {
  const tile = src('src/components/produce/ProduceTile.tsx')
  const slider = src('src/components/consumer/HarvestSlider.tsx')
  const staging = src('src/components/StagingBanner.tsx')

  it('the test-site notice is a small floating pill, not a full-width bar, and taps pass through it', () => {
    expect(staging).toMatch(/fixed left-2/)
    expect(staging).toMatch(/pointer-events-none/)
    expect(staging).not.toMatch(/sticky top-0/)
    expect(staging).toMatch(/NEXT_PUBLIC_VERCEL_ENV !== 'preview'\) return null/)
  })
  it('categories have a heading, glass chips with no box, and a tap scrolls to the harvests', () => {
    expect(home).toMatch(/L\('Categories', 'వర్గాలు'\)/)
    expect(home).toMatch(/<ProduceChipRow glass /)
    expect(home).not.toMatch(/rounded-2xl bg-gg-sage border border-gg-line px-2 py-2/)
    expect(home).toMatch(/onClick: \(\) => pickCategory\(chip\.key\)/)
    expect(home).toMatch(/if \(key !== 'all'\) scrollToHarvests\(\)/)
    expect(home).toMatch(/id="fresh-harvests"/)
    expect(home).toMatch(/getElementById\('fresh-harvests'\)\?\.scrollIntoView/)
    expect(tile).toMatch(/backdrop-blur/)
  })
  it('slider photos are shorter, and Most bought is highlighted with 🔥', () => {
    expect(slider).not.toMatch(/aspect-\[2\/1\]/)
    expect(slider).toMatch(/aspect-\[5\/2\]/)
    expect(slider).toMatch(/🔥 \{L\('Most bought'/)
  })
  it('the search box suggests words; a tap or the search button shows them all below (2026-12-22)', () => {
    expect(home).toMatch(/suggestSearches\(reachable, search, lang\)/)
    const box = home.slice(home.indexOf('<ProduceSearchBox'), home.indexOf('FEED_LOCATION_FILTERS.map'))
    expect(home).toMatch(/search\.trim\(\) \? nearCount \+ otherCount/)
    expect(box).toMatch(/onSearch=\{runSearch\}/)
    expect(box).toMatch(/onClick=\{\(\) => runSearch\(text\)\}/)
    expect(box).not.toMatch(/<Link|href=|<Image/)
    const run = home.slice(home.indexOf('const runSearch'), home.indexOf('// Harvest-list sort'))
    expect(run).toMatch(/setCategory\('all'\)[\s\S]*scrollToHarvests\(\)/)
  })
})

describe('owner changes, 2026-12-22', () => {
  const nav = src('src/components/BottomNav.tsx')
  const slider = src('src/components/consumer/HarvestSlider.tsx')

  it('cart is the raised round green button with a yellow count, and still opens the cart after login', () => {
    const cart = nav.slice(nav.indexOf('function CartButton('), nav.indexOf('/* ── Seller bar'))
    expect(cart).toMatch(/absolute -top-6 .*rounded-full/)
    expect(cart).toMatch(/bg-amber-400 text-green-950/)
    expect(cart).toMatch(/requireAuth\(\(\) => router\.push\('\/consumer\/cart'\)\)/)
  })
  it('cards and slides name the farmer, not the place', () => {
    expect(card).toMatch(/seller=\{farmer \? \{ text: farmer\.name,/)
    expect(card).not.toMatch(/source_farmer_village/)
    expect(home).not.toMatch(/farmer\.name\} · \{farmer\.village/)
    expect(slider).not.toMatch(/farmer\?\.village/)
  })
  it('the place still shows on both details pages', () => {
    expect(src('src/components/consumer/ProductDetail.tsx')).toMatch(/\{farmer\.village\}/)
    for (const f of ['src/app/consumer/produce/[id]/page.tsx', 'src/app/consumer/harvest/[harvestId]/page.tsx']) {
      expect(src(f)).toMatch(/<ProductDetail\b/)
    }
  })
  it('other farmers follow the nearby ones by themselves: no "Show all harvests" button', () => {
    expect(home).not.toMatch(/Show all harvests/)
    expect(home).toMatch(/i === nearCount && nearCount > 0/)
    expect(home).toMatch(/L\('From other farmers', 'ఇతర రైతుల నుండి'\)/)
  })
  it('still draws 15 cards at a time across both groups', () => {
    expect(home).toMatch(/displayItems\.slice\(0, visibleCount\)/)
  })
})

describe('Fresh from farms / All products tap (owner, 2026-12-22)', () => {
  it('scrolls down to the harvests; with no location it asks for that first', () => {
    const sw = home.slice(home.indexOf('FEED_LOCATION_FILTERS.map('), home.indexOf('<ProduceChipRow'))
    expect(sw).toMatch(/setShowLocationSheet\(true\)\s*else scrollToHarvests\(\)/)
  })
})

describe('+ on the slider stays on the screen (owner, 2026-12-22)', () => {
  const slider = src('src/components/consumer/HarvestSlider.tsx')
  const controls = slider.slice(slider.indexOf('{/* + adds this produce'))
  it('the + / − area never opens a page, and stops the slide from moving on', () => {
    expect(controls).toMatch(/e\.stopPropagation\(\); stay\(i\)/)
    expect(controls).not.toMatch(/open\(\)|router\.push/)
    expect(slider).toMatch(/if \(stayOn\.current === activeRef\.current\) return/)
  })
  it('puts the same line in the cart as the cards, after a live stock check', () => {
    const add = home.slice(home.indexOf('const addFromSlider'), home.indexOf('const sliderIntro'))
    expect(add).toMatch(/select\('stock_qty'\)/)
    expect(add).toMatch(/addItem\(feedCartLine\(/)
    expect(add).toMatch(/transport: transportFor\(reach, buyer\)/)
  })
})
