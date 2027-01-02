import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ACCOUNT_STEPS, aboutPhrases, accountError, answersFromRow, cleanAnswers, COUNTED_STEPS, EMPTY_ANSWERS, FARM_SIZES, farmSizeLabel, hasAnswers, hasPhrase,
  mergeAnswers, METHOD_CHOICES, METHODS, moreColumns, moreError, nextAccountStep, NO_FARM, ORG_TYPES, PROOF_TYPES, signupColumns, signupPath,
  stepAfterSave, stepColumns, stepError, togglePhrase, unfinishedStep, type SignupAnswers,
} from '@/lib/sellerSignup'
import { ownPhotoCheck } from '@/lib/sellerWriteRules'
import { slideDirection, stepOfState, stepsBehind } from '@/lib/useStepHistory'

// Seller registration in four slides (client, 2027-01-02).

const FULL: SignupAnswers = {
  ...EMPTY_ANSWERS,
  name: 'Rama Rao', phone: '9440012345', village: 'Pedavegi', district: 'Eluru', lat: 16.8, lng: 81.1, locationName: 'Pedavegi',
  method: 'natural', days: [2, 5], radiusKm: '10', charge: '30',
}
const AGG: SignupAnswers = { ...FULL, sells: 'collect', name: 'Sri Lakshmi Organics', method: '', orgType: 'fpo', contactPerson: 'Lakshmi  Devi ', address: ' Main Road,  Denduluru' }
const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const TE = /[ఀ-౿]/

describe('the client asked for at most four slides', () => {
  it('all must-fill answers are in the first three, the fourth is optional', () => {
    expect(COUNTED_STEPS).toEqual(['account', 'place', 'delivery', 'more'])
    expect(ACCOUNT_STEPS).not.toContain('more')
    expect(moreError(EMPTY_ANSWERS)).toBeNull()
    expect(moreError({ ...EMPTY_ANSWERS, sells: 'collect' })).toBeNull()
  })
})

describe('where a seller continues', () => {
  it('a new account starts at the second slide; after the third it is registered', () => {
    expect(nextAccountStep('place')).toBe('delivery')
    expect(nextAccountStep('delivery')).toBeNull()
  })
  // USE: a seller who stopped half way must not land on a dashboard where
  // "Add product" is switched off and nothing says why.
  it('half-filled account: the stored slide', () => {
    expect(unfinishedStep({ village: 'Pedavegi', signup_step: 'delivery' })).toBe('delivery')
    expect(unfinishedStep({ village: '', signup_step: 'place' })).toBe('place')
    expect(unfinishedStep({ account_type: 'aggregator', village: '', signup_step: 'place' })).toBe('place')
  })
  // USE: everyone already selling has signup_step NULL (or no such column).
  // They must never be sent back into registration.
  it('an existing seller with a village is finished, with or without the column', () => {
    expect(unfinishedStep({ village: 'Pedavegi', signup_step: null })).toBeNull()
    expect(unfinishedStep({ village: 'Pedavegi' })).toBeNull()
    expect(unfinishedStep({ village: 'Pedavegi', signup_step: 'junk' })).toBeNull()
    expect(unfinishedStep({ account_type: 'aggregator', village: 'Pedavegi' })).toBeNull()
    expect(unfinishedStep(null)).toBeNull()
  })
  it('an old account with no village continues at the second slide', () => {
    expect(unfinishedStep({ village: '  ', signup_step: null })).toBe('place')
  })
  it('each kind of seller continues on its own page, where its own login is', () => {
    expect(signupPath('aggregator')).toBe('/aggregator/signup')
    expect(signupPath('farmer')).toBe('/farmer/signup')
    expect(signupPath(null)).toBe('/farmer/signup')
  })
  // USE: going back to correct the village must not ask the later slides again.
  it('the stored slide only moves forward', () => {
    expect(stepAfterSave('place', 'place')).toBe('delivery')
    expect(stepAfterSave('delivery', 'place')).toBe('delivery')
    expect(stepAfterSave('delivery', 'delivery')).toBeNull()
    expect(stepAfterSave(null, 'place')).toBeNull()
  })
})

describe('checks', () => {
  it('a full form has nothing to say', () => {
    for (const a of [FULL, AGG]) {
      expect(accountError(a, 'secret1')).toBeNull()
      for (const s of ACCOUNT_STEPS) expect(stepError(s, a)).toBeNull()
    }
  })
  it.each([
    [{ name: ' ' }, 'secret1', /name/], [{ phone: '12345' }, 'secret1', /10-digit/], [{ phone: '1234567890' }, 'secret1', /10-digit/], [{}, '12345', /6 characters/],
  ])('first slide: %o / %s', (patch, pass, msg) => {
    const e = accountError({ ...FULL, ...patch }, pass)
    expect(e?.en).toMatch(msg)
    expect(e?.te).toMatch(TE)
  })
  it('no password is asked when the moderator registers, or once the account exists', () => {
    expect(accountError(FULL, null)).toBeNull()
  })
  it.each([
    ['place', { village: '' }, /village/], ['place', { district: '' }, /district/], ['place', { method: '' as const }, /method/],
    ['delivery', { days: [] }, /days/], ['delivery', { radiusKm: '' }, /distance/], ['delivery', { radiusKm: '0' }, /1 to 500/], ['delivery', { radiusKm: '999' }, /1 to 500/],
    ['delivery', { charge: '' }, /charge/], ['delivery', { charge: '100000' }, /too high/],
  ] as const)('%s %o', (step, patch, msg) => {
    const e = stepError(step, { ...FULL, ...patch } as SignupAnswers)
    expect(e?.en).toMatch(msg)
    expect(e?.te).toMatch(TE)
  })
  it.each([
    [{ orgType: '' as const }, /type/], [{ contactPerson: ' ' }, /contact person/], [{ village: '' }, /village/], [{ address: '' }, /address/],
  ])('aggregator, second slide: %o', (patch, msg) => {
    const e = stepError('place', { ...AGG, ...patch })
    expect(e?.en).toMatch(msg)
    expect(e?.te).toMatch(TE)
  })
  it('a farmer is never asked for the organisation, an aggregator never for the method', () => {
    expect(stepError('place', { ...FULL, orgType: '', contactPerson: '', address: '' })).toBeNull()
    expect(stepError('place', { ...AGG, method: '' })).toBeNull()
  })
  // USE: both the seller and the moderator read these.
  it('no check says "your": the moderator sees the same words', () => {
    const all = [accountError(EMPTY_ANSWERS, ''), stepError('place', EMPTY_ANSWERS), stepError('delivery', EMPTY_ANSWERS), stepError('place', { ...EMPTY_ANSWERS, sells: 'collect' }), moreError({ ...AGG, proofNo: '1' })]
    for (const e of all) expect(e?.en).not.toMatch(/\byou/i)
  })
  it('the four methods are the four the database allows', () => {
    expect(METHOD_CHOICES.map((m) => m.key)).toEqual([...METHODS])
    expect(src('scripts/staging-schema.sql')).toMatch(/farmers_method_check CHECK .*'natural'.*'organic'.*'low_chemical'.*'chemical'/)
  })
})

describe('what is saved', () => {
  it('a charge = the buyer pays it; free = the farmer does', () => {
    expect(stepColumns('delivery', FULL)).toEqual({ delivery_days: [2, 5], local_radius_km: 10, local_paid_by: 'buyer', local_delivery_charge: 30 })
    expect(stepColumns('delivery', { ...FULL, charge: '0' })).toMatchObject({ local_paid_by: 'farmer', local_delivery_charge: null })
  })
  // USE: an older farmer who finishes registration may have cargo set already.
  it('cargo settings are never touched', () => {
    const r = signupColumns('delivery', FULL)
    expect(r.ok && Object.keys(r.columns).filter((k) => /cargo|pickup/.test(k))).toEqual([])
  })
  // USE: a save lost on a bad network is repaired by the next slide's save.
  it('each save carries every answer so far', () => {
    const r = signupColumns('place', FULL)
    expect(r).toEqual({ ok: true, columns: { name: 'Rama Rao', village: 'Pedavegi', district: 'Eluru', lat: 16.8, lng: 81.1, location_name: 'Pedavegi', method: 'natural' } })
  })
  it('names the slide whose answer is missing', () => {
    expect(signupColumns('delivery', { ...FULL, village: '' })).toMatchObject({ ok: false, step: 'place' })
  })
  it('a typed village has no map point, and no place name pretending to be one', () => {
    expect(stepColumns('place', { ...FULL, lat: null, lng: null })).toMatchObject({ lat: null, lng: null, location_name: null })
  })
  // USE: pickle and pottery makers were shown to buyers as "Natural farming".
  it('"I don’t farm" is stored as no method', () => {
    const r = stepColumns('place', { ...FULL, method: NO_FARM })
    expect(r).toHaveProperty('method', null)
  })
  it('an aggregator: type, contact person and centre, and the method is left alone', () => {
    const r = stepColumns('place', AGG)
    expect(r).toMatchObject({ org_type: 'fpo', contact_person: 'Lakshmi Devi', farm_address: 'Main Road, Denduluru', village: 'Pedavegi' })
    expect(r).not.toHaveProperty('method')
    expect(stepColumns('place', FULL)).not.toHaveProperty('contact_person')
  })
})

describe('the optional slide', () => {
  const ID = '11111111-1111-4111-8111-111111111111'
  const mine = (f: string) => `https://db.example/storage/v1/object/public/farm-images/${ID}/${f}`
  const own = ownPhotoCheck([ID], 'https://db.example/')
  // USE: "what if user click continue" with nothing filled: it just goes on.
  it('nothing filled = nothing to save and nothing to complain about', () => {
    expect(moreColumns(FULL, own)).toEqual({})
    expect(moreColumns(AGG, own)).toEqual({})
  })
  it('a farmer: only what was filled', () => {
    expect(moreColumns({ ...FULL, farmSize: '1_to_5' }, own)).toEqual({ farm_size_range: '1_to_5' })
    expect(moreColumns({ ...FULL, photoUrl: mine('p.jpg'), coverUrl: mine('c.jpg'), about: ' Cow dung manure ' }, own))
      .toEqual({ photo_url: mine('p.jpg'), cover_photo_url: mine('c.jpg'), story_quote: 'Cow dung manure' })
  })
  it('someone who does not farm has no farm size, even if it was tapped before', () => {
    expect(moreColumns({ ...FULL, method: NO_FARM, farmSize: '1_to_5', about: 'Made at home' }, own)).toEqual({ story_quote: 'Made at home' })
  })
  it('an aggregator: how they aggregate and the proof', () => {
    expect(moreColumns({ ...AGG, about: 'Sorted and cleaned', proofType: 'gst', proofNo: ' 37abcde1234f1z5 ', proofUrl: mine('x.jpg') }, own))
      .toEqual({ how_we_aggregate: 'Sorted and cleaned', business_proof_type: 'gst', business_proof_no: '37ABCDE1234F1Z5', business_cert_url: mine('x.jpg') })
  })
  it('a tapped proof name with no number and no photo is not a proof', () => {
    expect(moreColumns({ ...AGG, proofType: 'udyam' }, own)).toEqual({})
    expect(moreError({ ...AGG, proofType: 'udyam' })).toBeNull()
  })
  it('a number alone does not say which proof it is', () => {
    expect(moreError({ ...AGG, proofNo: '123' })?.te).toMatch(TE)
    expect(moreError({ ...FULL, proofNo: '123' })).toBeNull()
  })
  // USE: these links are shown to buyers.
  it('a photo must be one this seller uploaded', () => {
    for (const bad of ['https://evil.example/x.jpg', mine('../other/x.jpg'), mine('a/b.jpg'), mine(''), mine('x.jpg').replace(ID, 'someone-else'), 'javascript:alert(1)']) {
      expect(own(bad)).toBe(false)
      expect(moreColumns({ ...FULL, photoUrl: bad }, own)).toEqual({})
    }
    expect(own(mine('profile-1.jpg'))).toBe(true)
  })
  it('a phrase is added and taken out with a tap, other words stay', () => {
    const one = togglePhrase('', 'No chemicals')
    expect(one).toBe('No chemicals')
    const two = togglePhrase('We farm since 1990.', 'Jeevamrutham')
    expect(two).toBe('We farm since 1990, Jeevamrutham')
    expect(hasPhrase(two, 'Jeevamrutham')).toBe(true)
    expect(togglePhrase(two, 'Jeevamrutham')).toBe('We farm since 1990')
    expect(hasPhrase('No chemicals at all', 'No chemicals')).toBe(false)
  })
  // USE: buyers read "No chemicals" as a promise.
  it('"No chemicals" is offered only to a natural farm', () => {
    const has = (a: SignupAnswers) => aboutPhrases(a).some((p) => p.en === 'No chemicals')
    expect(has(FULL)).toBe(true)
    for (const method of ['organic', 'low_chemical', 'chemical', NO_FARM] as const) expect(has({ ...FULL, method })).toBe(false)
    expect(has(AGG)).toBe(false)
    for (const a of [FULL, AGG, { ...FULL, method: NO_FARM } as SignupAnswers]) for (const p of aboutPhrases(a)) expect(p.te).toMatch(TE)
  })
  it('buyers see the tapped farm size on the farmer’s page', () => {
    expect(src('src/app/farmer/[slug]/page.tsx')).toContain('farm_size_range: farmSizeRange }}')
  })
  it('the farm size always says acres, in both languages', () => {
    for (const k of FARM_SIZES) { expect(farmSizeLabel(k)?.en).toMatch(/acre/); expect(farmSizeLabel(k)?.te).toMatch(/ఎకర/) }
    expect(farmSizeLabel(null)).toBeNull()
    expect(farmSizeLabel('huge')).toBeNull()
  })
})

describe('coming back', () => {
  const row = { name: 'Rama Rao', phone: '9440012345', village: 'Pedavegi', district: 'Eluru', lat: '16.8', lng: '81.1', location_name: 'Pedavegi', method: 'organic', signup_step: 'delivery', delivery_days: [5, 2], local_paid_by: 'farmer', local_delivery_charge: null, local_radius_km: 25 }
  it('the account fills the screens again', () => {
    expect(answersFromRow(row)).toEqual({ ...FULL, method: 'organic', radiusKm: '25', charge: '0' })
  })
  // USE: a new row is inserted as 'natural' before the farmer is asked. Shown
  // as ticked, a chemical farm would be listed as natural with one careless Next.
  it('the method is not shown as answered before it was asked', () => {
    expect(answersFromRow({ ...row, village: '', signup_step: 'place', method: 'natural' }).method).toBe('')
    expect(answersFromRow({ ...row, method: null }).method).toBe(NO_FARM)
  })
  it('an aggregator gets its own answers back', () => {
    expect(answersFromRow({ ...row, account_type: 'aggregator', org_type: 'fpo', contact_person: 'Lakshmi Devi', farm_address: 'Main Road' }))
      .toMatchObject({ sells: 'collect', orgType: 'fpo', contactPerson: 'Lakshmi Devi', address: 'Main Road' })
  })
  // USE: a phone shared by a farmer and an aggregator.
  it('the account decides what it sells, not an old draft', () => {
    expect(mergeAnswers(answersFromRow(row), { ...EMPTY_ANSWERS, sells: 'collect' }).sells).toBe('own')
  })
  it('a photo already added on this phone is kept', () => {
    expect(mergeAnswers(answersFromRow(row), { ...EMPTY_ANSWERS, photoUrl: 'https://x/p.jpg', farmSize: '5_to_10' })).toMatchObject({ photoUrl: 'https://x/p.jpg', farmSize: '5_to_10' })
  })
  it('an untouched form is not worth keeping; choosing "I sell" is not typing', () => {
    expect(hasAnswers({ ...EMPTY_ANSWERS, sells: 'collect' })).toBe(false)
    expect(hasAnswers({ ...EMPTY_ANSWERS, name: 'R' })).toBe(true)
  })
  it('what was typed on this phone wins over the account; gaps come from the account', () => {
    const saved = answersFromRow(row)
    const merged = mergeAnswers(saved, { ...EMPTY_ANSWERS, name: 'Rama', days: [1], phone: '9999999999' })
    expect(merged).toMatchObject({ name: 'Rama', phone: '9440012345', village: 'Pedavegi', days: [1], radiusKm: '25' })
    expect(mergeAnswers(saved, null)).toBe(saved)
  })
  it('a village from one and a map point from the other are never mixed', () => {
    const merged = mergeAnswers(answersFromRow(row), { ...EMPTY_ANSWERS, village: 'Denduluru', district: 'Eluru' })
    expect(merged).toMatchObject({ village: 'Denduluru', lat: null, lng: null, locationName: '' })
  })
  it('junk in a saved draft never breaks the form', () => {
    for (const junk of [null, 'x', 5, [], { days: 'x', lat: 'a', lng: 5, method: 'magic', charge: {}, phone: 7, sells: 'x', farmSize: 'huge', photoUrl: 'javascript:1', proofType: 'pan', orgType: 5 }]) {
      expect(cleanAnswers(junk)).toEqual(EMPTY_ANSWERS)
    }
    expect(cleanAnswers({ lat: 200, lng: 81 })).toMatchObject({ lat: null, lng: null })
  })
})

describe('slides', () => {
  const steps = ['a', 'b', 'c'] as const
  it('Next slides forward, Back slides back', () => {
    expect(slideDirection(steps, 'a', 'b')).toBe('fwd')
    expect(slideDirection(steps, 'c', 'b')).toBe('back')
  })
  it('only our own history entries are read', () => {
    expect(stepOfState({ yffStep: { form: 'f', step: 'b' } }, 'f', steps)).toBe('b')
    expect(stepOfState({ yffStep: { form: 'other', step: 'b' } }, 'f', steps)).toBeNull()
    expect(stepOfState({ yffStep: { form: 'f', step: 'zzz' } }, 'f', steps)).toBeNull()
    expect(stepOfState(null, 'f', steps)).toBeNull()
  })
  // USE: "Register another farmer" after the closing screen must not walk out of
  // the page: close() leaves one entry with nothing of the form behind it.
  it('an entry left by close() has nothing behind it', () => {
    expect(stepsBehind({ yffStep: { form: 'f', step: 'c' } }, 'f', steps)).toBe(2)
    expect(stepsBehind({ yffStep: { form: 'f', step: 'c', alone: true } }, 'f', steps)).toBe(0)
    expect(stepsBehind(null, 'f', steps)).toBe(0)
  })
  // USE: phones are shared; a password left in storage is readable by the next person.
  it('the password is never in what is kept on the phone', () => {
    const form = src('src/components/signup/SellerSignup.tsx')
    const calls = form.match(/writeDraft<Draft>\([^\n]*/g) ?? []
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) expect(call).not.toMatch(/password/i)
    expect(Object.keys(EMPTY_ANSWERS).join()).not.toMatch(/pass/i)
  })
  it('farmer, aggregator and moderator show the same slides', () => {
    expect(src('src/app/farmer/signup/page.tsx')).toContain('<SellerSignup sells="own" />')
    expect(src('src/app/aggregator/signup/page.tsx')).toContain('<SellerSignup sells="collect" />')
    for (const p of ['src/components/signup/SellerSignup.tsx', 'src/components/moderator/ModeratorFarmerSignup.tsx']) {
      expect(src(p)).toMatch(/import \{ AccountStep, DeliveryStep, MoreStep, PlaceStep, stepHeading \} from '@\/components\/signup\/SignupSteps'/)
      expect(src(p)).toMatch(/'Skip'|>Skip</)
    }
  })
  it('the dashboard sends an unfinished seller back, and opens "Add my first product"', () => {
    const dash = src('src/app/farmer/dashboard/page.tsx')
    expect(dash).toContain('router.replace(`${signupPath(farmer?.account_type)}?continue=1`)')
    expect(dash).toContain("q.get('add') === 'produce'")
    expect(src('src/components/signup/SellerSignup.tsx')).toContain('?add=produce')
  })
  // USE: the profile form had no "I don't farm" and would have saved Natural.
  it('saving a profile keeps "I don’t farm"', () => {
    expect(src('src/app/farmer/dashboard/page.tsx')).toContain('method: method === NO_FARM ? null : method')
    expect(src('src/app/moderator/farmers/[id]/edit/page.tsx')).toContain('method: f.method || NO_FARM')
    expect(src('src/components/moderator/ModeratorFarmerForm.tsx')).toContain(`<option value="${NO_FARM}">`)
  })
  it('a profile can be saved without a pickup point', () => {
    expect(src('src/app/farmer/dashboard/page.tsx')).not.toMatch(/pickupLocations\.length === 0\) \{\s*setError/)
  })
  it('the slide is switched off for people who ask for less motion', () => {
    expect(src('src/app/globals.css')).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.step-fwd, \.step-back \{ animation: none; \}/)
  })
  it('the columns are in the migration, the schema copy and the production check', () => {
    for (const p of ['scripts/seller-signup-migration.sql', 'scripts/staging-schema.sql', 'scripts/CHECK-prod-migrations.sql']) {
      for (const c of ['delivery_days', 'signup_step', 'farm_size_range', 'org_type', 'business_proof_type', 'business_proof_no']) expect(src(p)).toContain(c)
    }
  })
  it('the database allows exactly these choices', () => {
    const sql = src('scripts/seller-signup-migration.sql')
    const list = (v: readonly string[]) => `IN (${v.map((x) => `'${x}'`).join(', ')})`
    for (const v of [ACCOUNT_STEPS, FARM_SIZES, ORG_TYPES, PROOF_TYPES]) expect(sql).toContain(list(v))
  })
  // USE: the proof number and the organisation type are for our team only.
  it('of the new columns only the farm size is readable with the public key', () => {
    const grants = src('scripts/seller-signup-migration.sql').match(/^GRANT.*$/gm)
    expect(grants).toEqual(['GRANT SELECT (farm_size_range) ON public.farmers TO anon, authenticated;'])
  })
  it('a closed account forgets them', () => {
    for (const p of ['scripts/seller-signup-migration.sql', 'scripts/staging-schema.sql']) {
      expect(src(p)).toMatch(/WHEN \(NEW\.slug LIKE '~deleted-%'\) EXECUTE FUNCTION public\.farmers_forget_signup/)
      expect(src(p)).toContain('NEW.business_proof_no := NULL')
    }
  })
  // USE: the old agreement said buyers see the farmer's phone number. They do not.
  it('the aggregator agreement promises what the app does, in both languages', () => {
    const t = src('src/components/signup/AggregatorAgreement.tsx')
    expect(t).toMatch(/buyers can see the farmer’s name and village/)
    expect(t).not.toMatch(/phone number being shown/)
    expect((t.match(/^    te: '/gm) ?? []).length).toBe(4)
  })
})
