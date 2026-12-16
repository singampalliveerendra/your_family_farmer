import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Client 2026-12-16: "Who grew it?" can add a new farmer right there, saved
// and selected, instead of sending the aggregator away to the farmers page.

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('+ Add new farmer on the "Who grew it?" screen', () => {
  const picker = src('src/components/SourceFarmerPicker.tsx')
  it('saves through the same API as the farmers page, then selects the new farmer', () => {
    const inline = picker.slice(picker.indexOf('export function AddSourceFarmerInline('))
    expect(inline).toContain("method: 'POST'")
    expect(inline).toMatch(/onAdded\(\{ id: f\.id, name: f\.name, village: f\.village \?\? null \}\)/)
    expect(picker).toContain('onAdded={(o) => { onAdded!(o); onChange(o.id) }}')
  })
  it('asks the same things the farmers page does: name and a 10-digit phone', () => {
    const inline = picker.slice(picker.indexOf('export function AddSourceFarmerInline('))
    expect(inline).toContain("Please enter the farmer's name.")
    expect(inline).toMatch(/phone\.replace\(\/\\D\/g, ''\)\.length !== 10/)
  })
  it('opens by itself when the aggregator has no farmers yet', () => {
    expect(picker).toContain('startOpen={noSourceFarmers}')
  })
  it('the farmer form uses the aggregator endpoint', () => {
    const f = src('src/app/farmer/dashboard/page.tsx')
    expect(f).toContain('addEndpoint="/api/aggregator/source-farmers"')
    expect(f).toContain('onAdded={addSourceFarmer}')
  })
  it('the moderator form uses the moderator endpoint for that aggregator (parity)', () => {
    const m = src('src/app/moderator/listings/ListingForm.tsx')
    const grower = m.slice(m.indexOf("{step === 'grower' && ("), m.indexOf("{step === 'photo' && ("))
    expect(grower).toContain('endpoint="/api/moderator/source-farmers"')
    expect(grower).toContain('aggregatorId={farmerId}')
    expect(grower).toContain('source_farmer_id: o.id')
  })
})
