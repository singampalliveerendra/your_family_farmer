import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Client, 2026-11-05: the produce form in numbered steps, each following from
// the last. Regrouped 2026-11-10: shelf life, availability, photos, and the
// Story and Quality details subsections all moved into step 1 "What are you
// selling?". Then (client card 2026-11-10) "How do you want to sell?" below
// it: Retail / Wholesale / Both, the unit, packs and prices
// (src/components/SellHowFields.tsx). So 4 steps: what → how do you want to
// sell → how much & when → delivery. Pins the ORDER in both forms.

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const inOrder = (s: string, marks: string[]) => {
  const at = marks.map((m) => {
    const i = s.indexOf(m)
    expect(i, `missing: ${m}`).toBeGreaterThan(-1)
    return i
  })
  expect(at).toEqual([...at].sort((a, b) => a - b))
}

describe('farmer / aggregator produce form — one screen at a time (2026-12-16)', () => {
  // Farmers found the 4-step single page confusing (2026-12-15). It is now a
  // set of screens (src/lib/produceWizard.ts): must-fill first, the optional
  // details on one "+ Add" screen, then Check & Publish.
  const f = src('src/app/farmer/dashboard/page.tsx')
  const form = f.slice(f.indexOf('function ProduceListingFormInner({'), f.indexOf('function PreviewModal('))
  it('shows the screens in order: what → grower → photo → price → stock → delivery → extras → review', () => {
    inOrder(form, [
      "{step === 'what' && (", '<ProducePicker',
      "{step === 'grower' && (", '<SourceFarmerPicker',
      "{step === 'photo' && (", '<PhotoPicker',
      "{step === 'price' && (", '<SellHowFields',
      "{step === 'stock' && (", '{/* Quantity. The label', '{/* Shelf life (required)', '<HarvestManager',
      "{step === 'delivery' && (", '<DeliveryFields', '<PickupPointsEditor',
      "{step === 'extras' && (", '{/* Farming method */}', '{/* Description */}', '{/* Quality params */}', '{/* Availability window', '{/* Category (#9)', '{/* Emoji picker */}',
      "{step === 'review' && (", '<PreviewCardView', '<ReviewRow',
      '<WizardNav',
    ])
    expect(form).not.toMatch(/<FormStep n=/)
  })
  it('the optional details are + Add cards that can be skipped', () => {
    const extras = form.slice(form.indexOf("{step === 'extras' && ("), form.indexOf("{step === 'review' && ("))
    expect((extras.match(/<ExtraCard /g) ?? []).length).toBe(7)
    expect(form).toContain("Skip — add these later")
  })
  it('Publish sends the farmer to the first unfinished screen; Next checks the screen', () => {
    const pub = form.slice(form.indexOf('const handlePublish = async () => {'))
    expect(pub.indexOf('firstFailingStep(steps, stepError)')).toBeGreaterThan(-1)
    expect(pub.indexOf('firstFailingStep(steps, stepError)')).toBeLessThan(pub.indexOf('setLoading(true)'))
    expect(form).toMatch(/const goNext = \(\) => \{\s*const e = stepError\(step\)/)
  })
  it('a photo is optional, and the button says it can be skipped', () => {
    expect(form).toMatch(/case 'photo':\s*return null/)
    expect(form).toContain("step === 'photo' && photos.length === 0")
    expect(form).toContain('L(SKIP_PHOTO.en, SKIP_PHOTO.te)')
  })
  it('the error sits just above the Back / Next bar', () => {
    const err = form.indexOf('{error && (', form.indexOf("{step === 'review' && ("))
    expect(err).toBeGreaterThan(-1)
    expect(err).toBeLessThan(form.indexOf('<WizardNav'))
  })
  it('copy never brings over the old stock or dates', () => {
    expect(form).toContain("useState(editData?.stock_qty != null ? String(editData.stock_qty) : '')")
    expect(form).toContain("useState(editData?.availability_from ?")
    expect(form).toContain('const seed = editData ?? templateData ?? null')
  })
})

describe('moderator produce form (parity) — the same screens', () => {
  const m = src('src/app/moderator/listings/ListingForm.tsx')
  it('shows the same screens in the same order', () => {
    inOrder(m, [
      "{step === 'what' && (", '<Field label="Farmer *">', '<ProducePicker', '<Field label="Or type the harvest name *">',
      "{step === 'grower' && (", '<Field label="Farmer who grows this *">',
      "{step === 'photo' && (", '<PhotoPicker',
      "{step === 'price' && (", '<SellHowFields',
      "{step === 'stock' && (", '<Field label="Stock available">', '<Field label="First harvest date & time *">', '<Field label="Shelf life (days) *">', '<HarvestManager api="moderator"\n',
      "{step === 'delivery' && (", '<DeliveryFields', '<PickupPointsSummary',
      "{step === 'extras' && (", '<Field label="Method">', '<Field label="Variety">', '<Field label="Description">', '<Field label="Brix (sweetness)">', '<Field label="Available from">', '<Field label="Category">',
      "{step === 'review' && (", '<ReviewRow',
      '<WizardNav',
    ])
    expect(m).not.toMatch(/<ModStep |<ModSubsection /)
  })
  it('a photo is optional and Save goes to the first unfinished screen', () => {
    expect(m).toMatch(/case 'photo':\s*return null/)
    expect(m).toContain('SKIP_PHOTO.en')
    const sub = m.slice(m.indexOf('const submit = async () => {'))
    expect(sub.indexOf('firstFailingStep(steps, stepError)')).toBeLessThan(sub.indexOf('setSubmitting(true)'))
  })
  it('Enter in a box moves on; only the Check screen saves', () => {
    expect(m).toContain("onSubmit={(e) => { e.preventDefault(); if (step === 'review') submit(); else goNext() }}")
  })
})

describe('no separate wholesale transport question (client 2026-11-13)', () => {
  it('the Delivery step has only the Courier box — bulk delivery follows it', () => {
    for (const p of ['src/app/farmer/dashboard/page.tsx', 'src/app/moderator/listings/ListingForm.tsx']) {
      expect(src(p)).not.toMatch(/WholesaleFields|Can you transport anywhere in India/)
    }
  })
  it('the grower note no longer promises the phone', () => {
    for (const p of ['src/components/SourceFarmerPicker.tsx', 'src/components/SourceFarmersManager.tsx']) {
      expect(src(p)).not.toMatch(/name, village and phone/)
    }
  })
})
