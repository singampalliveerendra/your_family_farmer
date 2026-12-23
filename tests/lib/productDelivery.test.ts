import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { deliveryNotes } from '../../src/lib/productDelivery'
import type { Reachability } from '../../src/lib/retailReach'

const en = (e: string) => e
const text = (item: Parameters<typeof deliveryNotes>[0], reach: Reachability | null) => deliveryNotes(item, reach, en).map((n) => n.text)
const local: Reachability = { show: true, kind: 'local', distKm: 1, charge: null }
const far: Reachability = { show: false, kind: 'out_of_range', distKm: 40, charge: null }
const unknown: Reachability = { show: true, kind: 'unknown', distKm: null, charge: null }
const sent = (charge: number): Reachability => ({ show: true, kind: 'transport', distKm: 40, charge })

describe('delivery line on the product page', () => {
  it('near the farm: what the farmer offers', () => {
    expect(text({ delivery_mode: 'both' }, local)).toEqual(['Home delivery or farm pickup'])
    expect(text({ delivery_mode: 'courier' }, local)).toEqual(['Home delivery'])
    expect(text({ delivery_mode: 'pickup' }, local)).toEqual(['Pickup only. The farmer doesn’t deliver this'])
  })
  it('too far: pickup only, said once', () => {
    expect(text({ delivery_mode: 'both' }, far)).toEqual(['This farmer does not deliver to your area. Pickup only'])
    expect(text({ delivery_mode: 'pickup' }, far)).toHaveLength(1)
  })
  it('sent by courier or cargo, with who pays', () => {
    expect(text({ delivery_mode: 'both' }, sent(60))).toEqual(['Sent by courier, ₹60 transport'])
    expect(text({ delivery_mode: 'both' }, sent(0))).toEqual(['Sent by courier, free transport'])
    expect(text({ delivery_mode: 'both', courier_type: 'cargo' }, sent(0))[0]).toMatch(/Pay the cargo company/)
    expect(text({ delivery_mode: 'both', courier_type: 'both', delivery_paid_by: 'farmer' }, sent(0))).toEqual(['Sent by cargo, free delivery'])
  })
  it('promises nothing when we do not know where the buyer is', () => {
    expect(text({ delivery_mode: 'both' }, unknown)).toEqual([])
    expect(text({ delivery_mode: 'both' }, null)).toEqual([])
  })
})

describe('the product page keeps every detail (owner, 2026-12-23)', () => {
  const view = readFileSync(join(__dirname, '../../src/components/consumer/ProductDetail.tsx'), 'utf8')
  it.each([
    'item.variety', 'item.description', 'item.how_we_grow', 'item.video_url', 'item.brix', 'item.soil_ph', 'item.pesticide_result',
    'item.availability_from', 'item.availability_to', 'item.harvest_frequency', 'item.rating_avg', 'item.review_count', 'harvest.shelf',
    'harvestClock(', 'categoryLabel(', 'methodLabel(', 'tiers.map', 'grower.village', '<LanguageToggle', '<ShareButton', '<BackButton', '<EditableQty',
  ])('%s', (s) => expect(view).toContain(s))
})
