import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// Registering a farmer or an aggregator, by themselves and by the moderator, against an
// in-memory Supabase that can be "one migration behind".

const ME = '11111111-1111-4111-8111-111111111111'
type Row = Record<string, unknown>
let farmers: Row[]
let missing: string[]
/** Every write, in order, as sent. */
let writes: Row[]

const noColumn = (c: string) => ({ data: null, error: { message: `Could not find the '${c}' column of 'farmers' in the schema cache` } })
function query() {
  const filters: Array<(r: Row) => boolean> = []
  let op: 'select' | 'update' | 'insert' = 'select'
  let set: Row = {}
  let named = ''
  let single = false
  const run = () => {
    const bad = missing.find((c) => (op === 'select' ? named.includes(c) : c in set))
    if (bad) return op === 'select' ? { data: null, error: { message: `column farmers.${bad} does not exist` } } : noColumn(bad)
    if (op === 'insert') { const row = { id: 'new-id', ...set }; farmers.push(row); writes.push(set); return { data: row, error: null } }
    const hit = farmers.filter((r) => filters.every((f) => f(r)))
    if (op === 'update') { writes.push(set); hit.forEach((r) => Object.assign(r, set)) }
    return { data: single ? hit[0] ?? null : hit.map((r) => ({ ...r })), error: null }
  }
  const b: Record<string, unknown> = {
    select: (c?: string) => { if (op === 'select') named = c ?? ''; return b },
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b },
    neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return b },
    or: (s: string) => { const phones = s.split(',').map((p) => p.split('.eq.')[1]); filters.push((r) => phones.includes(String(r.phone))); return b },
    limit: () => b,
    update: (s: Row) => { op = 'update'; set = s; return b },
    insert: (s: Row) => { op = 'insert'; set = s; return b },
    maybeSingle: () => { single = true; return b },
    single: () => { single = true; return b },
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
  }
  return b
}
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: () => query() }) }))

let seller: string | null = ME
let moderator: { id: string; zone: string } | null = null
vi.mock('@/lib/farmer-session', () => ({ getFarmerSessionFromRequest: () => (seller ? { farmerId: seller } : null), setFarmerSessionCookie: () => {} }))
vi.mock('@/lib/moderator-session', () => ({
  isModeratorRequest: () => !!moderator, getModeratorZone: () => moderator?.zone ?? '', getModeratorId: () => moderator?.id ?? null,
}))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => true }))
const translated: string[] = []
vi.mock('@/lib/translateAfterSave', async (real) => ({ ...(await real<object>()), translateFarmerAfterSave: (id: string) => { translated.push(id) } }))
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://db.example'

const signup = await import('@/app/api/farmer/signup/route')
const register = await import('@/app/api/auth/register/route')
const registerAgg = await import('@/app/api/aggregator/register/route')
const mod = await import('@/app/api/moderator/farmers/route')
const modOne = await import('@/app/api/moderator/farmers/[id]/route')
const profile = await import('@/app/api/farmer/profile/route')

const req = (method: string, body?: unknown) =>
  new NextRequest('http://localhost/x', { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
const ANSWERS = { name: 'Rama Rao', phone: '9440012345', village: 'Pedavegi', district: 'Eluru', lat: 16.8, lng: 81.1, locationName: 'Pedavegi', method: 'organic', days: [5, 2], radiusKm: '10', charge: '30' }
const AGG = { ...ANSWERS, sells: 'collect', name: 'Sri Lakshmi Organics', orgType: 'fpo', contactPerson: 'Lakshmi Devi', address: 'Main Road' }
const photo = (id: string, f = 'p.jpg') => `https://db.example/storage/v1/object/public/farm-images/${id}/${f}`
const me = () => farmers.find((f) => f.id === ME)!

beforeEach(() => {
  farmers = [{ id: ME, account_type: 'farmer', name: 'Rama', phone: '9440012345', village: '', district: '', method: 'natural', signup_step: 'place', cargo_services: ['VRL'], region_slug: 'tadepalligudem' }]
  missing = []; writes = []; translated.length = 0; seller = ME; moderator = null
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('the farmer creates an account', () => {
  const body = { name: 'Sita', phone: '9000000009', password: 'secret1' }
  it('a new account waits at the second slide', async () => {
    const r = await register.POST(req('POST', body))
    expect(r.status).toBe(200)
    expect(farmers.at(-1)).toMatchObject({ name: 'Sita', signup_step: 'place', village: '' })
  })
  // USE: production may get the code before the SQL. Nobody may be turned away.
  it('registers on a database without the new column', async () => {
    missing = ['signup_step']
    expect((await register.POST(req('POST', body))).status).toBe(200)
    expect(farmers.at(-1)).toMatchObject({ name: 'Sita' })
  })
  it('a number that has a farmer account is refused', async () => {
    expect((await register.POST(req('POST', { ...body, phone: '9440012345' }))).status).toBe(409)
  })
})

describe('the aggregator creates an account', () => {
  const body = { name: 'Sri Lakshmi Organics', phone: '9000000006', password: 'secret1', terms_accepted: true }
  // USE: the contact person moved to the second slide.
  it('name, number, password and the agreement are enough', async () => {
    const r = await registerAgg.POST(req('POST', body))
    expect(r.status).toBe(200)
    expect(farmers.at(-1)).toMatchObject({ account_type: 'aggregator', name: 'Sri Lakshmi Organics', contact_person: null, signup_step: 'place', method: 'organic' })
    expect(farmers.at(-1)!.terms_accepted_at).toBeTruthy()
  })
  it('no agreement, no account', async () => {
    expect((await registerAgg.POST(req('POST', { ...body, terms_accepted: false }))).status).toBe(400)
    expect(farmers).toHaveLength(1)
  })
  it('works on a database without the new column', async () => {
    missing = ['signup_step']
    expect((await registerAgg.POST(req('POST', body))).status).toBe(200)
  })
  it('a farmer’s number may also have an aggregator account, but not two', async () => {
    expect((await registerAgg.POST(req('POST', { ...body, phone: '9440012345' }))).status).toBe(200)
    expect((await registerAgg.POST(req('POST', { ...body, phone: '9440012345' }))).status).toBe(409)
  })
  it('the next slides are saved like a farmer’s, with its own questions', async () => {
    Object.assign(me(), { account_type: 'aggregator', method: 'organic' })
    expect(await (await signup.PATCH(req('PATCH', { done: 'place', ...AGG }))).json()).toMatchObject({ ok: true, step: 'delivery' })
    expect(me()).toMatchObject({ org_type: 'fpo', contact_person: 'Lakshmi Devi', farm_address: 'Main Road', village: 'Pedavegi', method: 'organic' })
    expect(await (await signup.PATCH(req('PATCH', { done: 'delivery', ...AGG }))).json()).toMatchObject({ ok: true, step: null })
  })
  // USE: the body comes from the phone: a farmer's form must not skip the aggregator's questions.
  it('the account decides which questions count, not the form', async () => {
    me().account_type = 'aggregator'
    const r = await signup.PATCH(req('PATCH', { done: 'place', ...ANSWERS, sells: 'own' }))
    expect(r.status).toBe(400)
  })
})

describe('the other slides', () => {
  it('saves a slide and moves on', async () => {
    const r = await signup.PATCH(req('PATCH', { done: 'place', ...ANSWERS }))
    expect(await r.json()).toMatchObject({ ok: true, step: 'delivery' })
    expect(me()).toMatchObject({ village: 'Pedavegi', lat: 16.8, signup_step: 'delivery', method: 'organic' })
  })
  it('the third slide finishes, with everything saved and cargo untouched', async () => {
    expect(await (await signup.PATCH(req('PATCH', { done: 'delivery', ...ANSWERS }))).json()).toMatchObject({ ok: true, step: null })
    expect(me()).toMatchObject({ signup_step: null, method: 'organic', delivery_days: [2, 5], local_radius_km: 10, local_paid_by: 'buyer', local_delivery_charge: 30, cargo_services: ['VRL'] })
    // The id lets the phone reopen the optional slide after a reload.
    expect(await (await signup.GET(req('GET'))).json()).toEqual({ step: null, id: ME })
  })
  it('a missing answer is refused, naming its slide', async () => {
    const r = await signup.PATCH(req('PATCH', { done: 'delivery', ...ANSWERS, district: '' }))
    expect(r.status).toBe(400)
    expect(await r.json()).toMatchObject({ step: 'place' })
    expect(writes).toEqual([])
  })
  // USE: the body comes from the phone; only the questions' own columns may change.
  it('cannot change the phone, slug, plan or role', async () => {
    await signup.PATCH(req('PATCH', { done: 'place', ...ANSWERS, phone: '9999999999', slug: 'x', account_type: 'aggregator', region_slug: 'far', active: false }))
    expect(Object.keys(writes[0]).sort()).toEqual(['district', 'lat', 'lng', 'location_name', 'method', 'name', 'signup_step', 'village'])
    expect(me()).toMatchObject({ phone: '9440012345', account_type: 'farmer' })
  })
  it('works one migration behind: the rest is saved and the farmer can finish', async () => {
    missing = ['signup_step', 'delivery_days']
    delete me().signup_step
    expect((await signup.PATCH(req('PATCH', { done: 'delivery', ...ANSWERS }))).status).toBe(200)
    expect(me()).toMatchObject({ village: 'Pedavegi', local_radius_km: 10 })
    expect(await (await signup.GET(req('GET'))).json()).toEqual({ step: null, id: ME })
  })
  it('continues from any phone with the answers so far', async () => {
    await signup.PATCH(req('PATCH', { done: 'place', ...ANSWERS }))
    const j = await (await signup.GET(req('GET'))).json()
    expect(j).toMatchObject({ step: 'delivery', id: ME, answers: { sells: 'own', name: 'Rama Rao', phone: '9440012345', village: 'Pedavegi', method: 'organic', days: [] } })
  })
  it('logged out: nothing to continue, nothing saved', async () => {
    seller = null
    expect(await (await signup.GET(req('GET'))).json()).toEqual({ step: null })
    expect((await signup.PATCH(req('PATCH', { done: 'place', ...ANSWERS }))).status).toBe(401)
  })
  it('"I don’t farm" is saved as no method', async () => {
    await signup.PATCH(req('PATCH', { done: 'place', ...ANSWERS, method: 'none' }))
    expect(me().method).toBeNull()
  })
  it('the dashboard is told the slide to go back to', async () => {
    expect((await (await profile.GET(req('GET'))).json()).farmer).toMatchObject({ signup_step: 'place' })
    missing = ['signup_step', 'other_links', 'farm_size_range']
    expect((await (await profile.GET(req('GET'))).json()).farmer).toMatchObject({ id: ME })
  })
})

describe('the optional slide', () => {
  const MORE = { ...ANSWERS, photoUrl: photo(ME), farmSize: '1_to_5', about: 'Cow dung manure' }
  it('saves only what was filled, and translates the words', async () => {
    expect((await signup.PATCH(req('PATCH', { done: 'more', ...MORE }))).status).toBe(200)
    expect(writes).toEqual([{ photo_url: photo(ME), farm_size_range: '1_to_5', story_quote: 'Cow dung manure' }])
    expect(translated).toEqual([ME])
  })
  it('Continue with nothing filled writes nothing', async () => {
    expect((await signup.PATCH(req('PATCH', { done: 'more', ...ANSWERS }))).status).toBe(200)
    expect(writes).toEqual([])
  })
  it('never finishes a registration that is not finished', async () => {
    await signup.PATCH(req('PATCH', { done: 'more', ...MORE }))
    expect(me().signup_step).toBe('place')
  })
  it('another person’s photo is not taken', async () => {
    await signup.PATCH(req('PATCH', { done: 'more', ...ANSWERS, photoUrl: photo('someone-else'), coverUrl: 'https://evil.example/x.jpg' }))
    expect(writes).toEqual([])
  })
  it('works without the new columns', async () => {
    missing = ['farm_size_range']
    expect((await signup.PATCH(req('PATCH', { done: 'more', ...MORE }))).status).toBe(200)
    expect(me()).toMatchObject({ photo_url: photo(ME), story_quote: 'Cow dung manure' })
    expect((await signup.PATCH(req('PATCH', { done: 'more', ...ANSWERS, farmSize: '1_to_5' }))).status).toBe(200)
  })
  it('an aggregator’s proof number needs its name', async () => {
    me().account_type = 'aggregator'
    expect((await signup.PATCH(req('PATCH', { done: 'more', ...AGG, proofNo: '37ABC' }))).status).toBe(400)
    expect((await signup.PATCH(req('PATCH', { done: 'more', ...AGG, proofNo: '37ABC', proofType: 'gst' }))).status).toBe(200)
    expect(me()).toMatchObject({ business_proof_type: 'gst', business_proof_no: '37ABC' })
  })
})

describe('the moderator registers a seller with the same slides', () => {
  const NEW = { ...ANSWERS, phone: '9000000008' }
  beforeEach(() => { moderator = { id: 'mod-1', zone: 'eluru' } })
  it('everything at once, finished, in their zone, with a code', async () => {
    const r = await mod.POST(req('POST', { signup: NEW }))
    expect(r.status).toBe(200)
    const row = farmers.at(-1)!
    expect(row).toMatchObject({ name: 'Rama Rao', phone: '9000000008', village: 'Pedavegi', method: 'organic', account_type: 'farmer', region_slug: 'eluru', registered_by_moderator: 'mod-1', delivery_days: [2, 5], local_radius_km: 10, local_paid_by: 'buyer', local_delivery_charge: 30 })
    expect(row.activation_code).toMatch(/^YFF-/)
    expect(row.signup_step ?? null).toBeNull()
  })
  it('the same checks as the farmer', async () => {
    const r = await mod.POST(req('POST', { signup: { ...NEW, days: [] } }))
    expect(r.status).toBe(400)
    expect(await r.json()).toMatchObject({ step: 'delivery' })
    expect((await mod.POST(req('POST', { signup: { ...NEW, phone: '12' } }))).status).toBe(400)
    expect(farmers).toHaveLength(1)
  })
  // USE: two farmer accounts on one number, and the farmer logs in to the wrong one.
  it('a number that has a farmer account is refused; an aggregator one is not', async () => {
    const r = await mod.POST(req('POST', { signup: ANSWERS }))
    expect(r.status).toBe(409)
    expect(await r.json()).toMatchObject({ step: 'account' })
    me().account_type = 'aggregator'
    expect((await mod.POST(req('POST', { signup: ANSWERS }))).status).toBe(200)
  })
  it('works without the delivery_days column', async () => {
    missing = ['delivery_days']
    expect((await mod.POST(req('POST', { signup: NEW }))).status).toBe(200)
    expect(farmers.at(-1)).toMatchObject({ local_radius_km: 10 })
  })
  it('the long form still works, and sends no delivery settings', async () => {
    const r = await mod.POST(req('POST', { name: 'Shop', phone: '9000000007', account_type: 'aggregator', contact_person: 'Ravi' }))
    expect(r.status).toBe(200)
    expect(farmers.at(-1)).toMatchObject({ account_type: 'aggregator', contact_person: 'Ravi' })
    expect(farmers.at(-1)).not.toHaveProperty('local_radius_km')
  })
  it('"does not farm" is not turned into natural', async () => {
    await mod.POST(req('POST', { signup: { ...NEW, method: 'none' } }))
    expect(farmers.at(-1)!.method).toBeNull()
  })
  it('an aggregator too, with its own questions', async () => {
    const r = await mod.POST(req('POST', { signup: { ...AGG, phone: '9000000005' } }))
    expect(r.status).toBe(200)
    expect(farmers.at(-1)).toMatchObject({ account_type: 'aggregator', name: 'Sri Lakshmi Organics', contact_person: 'Lakshmi Devi', org_type: 'fpo', farm_address: 'Main Road', method: 'organic', delivery_days: [2, 5] })
    expect((await mod.POST(req('POST', { signup: { ...AGG, phone: '9000000005' } }))).status).toBe(409)
    expect((await mod.POST(req('POST', { signup: { ...AGG, phone: '9000000004', contactPerson: '' } }))).status).toBe(400)
  })
  describe('the optional slide, after they are registered', () => {
    const save = (body: unknown, id = ME) => modOne.PATCH(req('PATCH', body), { params: Promise.resolve({ id }) })
    beforeEach(() => { me().region_slug = 'eluru' })
    it('saves only what was filled', async () => {
      expect((await save({ more: { ...ANSWERS, coverUrl: photo(ME, 'c.jpg'), farmSize: 'above_10' } })).status).toBe(200)
      expect(writes).toEqual([{ cover_photo_url: photo(ME, 'c.jpg'), farm_size_range: 'above_10' }])
    })
    it('nothing filled is fine, and writes nothing', async () => {
      expect((await save({ more: ANSWERS })).status).toBe(200)
      expect(writes).toEqual([])
    })
    it('works without the new columns', async () => {
      missing = ['farm_size_range']
      expect((await save({ more: { ...ANSWERS, farmSize: 'above_10' } })).status).toBe(200)
      expect(writes).toEqual([])
    })
    it('only for a seller in their zone', async () => {
      me().region_slug = 'far'
      expect((await save({ more: { ...ANSWERS, farmSize: 'above_10' } })).status).toBe(404)
      expect(writes).toEqual([])
    })
    it('the edit form can set "does not farm", never for an aggregator', async () => {
      await save({ method: 'none' })
      expect(me().method).toBeNull()
      Object.assign(me(), { account_type: 'aggregator', method: 'organic' })
      await save({ method: 'none', name: 'X' })
      expect(me().method).toBe('organic')
    })
  })
  it('not a moderator = 401', async () => {
    moderator = null
    expect((await mod.POST(req('POST', { signup: NEW }))).status).toBe(401)
  })
})
