import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// Quick edit routes (2026-12-10) against an in-memory Supabase: a seller can
// change only their own produce, a moderator only a farmer in their zone, and
// one bad row never blocks the others.

const ME = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const L_LOOSE = '33333333-3333-4333-8333-333333333333'
const L_HARVEST = '44444444-4444-4444-8444-444444444444'
const L_OTHER = '55555555-5555-4555-8555-555555555555'
const H_OLD = '66666666-6666-4666-8666-666666666666'
const H_NEW = '77777777-7777-4777-8777-777777777777'

type Row = Record<string, unknown>
let db: Record<string, Row[]>
/** Runs once just before the next update lands: an order (or another editor) in between. */
let beforeUpdate: (() => void) | null = null

function seed() {
  db = {
    farmers: [
      { id: ME, account_type: 'aggregator', region_slug: 'tpg', sheet_preset: 'godhan' },
      { id: OTHER, account_type: 'farmer', region_slug: 'far' },
    ],
    produce_listings: [
      { id: L_LOOSE, farmer_id: ME, name: 'Tomato', unit: 'kg', status: 'available', sale_mode: 'retail', price_tier_1_price: 40, stock_qty: 10 },
      { id: L_HARVEST, farmer_id: ME, name: 'Pesalu', unit: 'kg', status: 'available', sale_mode: 'retail', price_tier_1_price: 130, stock_qty: null },
      { id: L_OTHER, farmer_id: OTHER, name: 'Mango', unit: 'kg', status: 'available', sale_mode: 'retail', price_tier_1_price: 100, stock_qty: 5 },
    ],
    harvests: [
      { id: H_OLD, produce_listing_id: L_HARVEST, harvested_at: '2026-12-01T00:00:00Z', stock_qty: 3, paused: false },
      { id: H_NEW, produce_listing_id: L_HARVEST, harvested_at: '2026-12-08T00:00:00Z', stock_qty: 20, paused: false },
    ],
  }
}

function query(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  let op: 'select' | 'update' = 'select'
  let set: Row | null = null
  let single = false
  const run = () => {
    if (op === 'update' && beforeUpdate) { const f = beforeUpdate; beforeUpdate = null; f() }
    const hit = (db[table] ?? []).filter((r) => filters.every((f) => f(r)))
    if (op === 'update') hit.forEach((r) => Object.assign(r, set))
    if (single) return { data: hit[0] ?? null, error: null }
    return { data: hit.map((r) => ({ ...r })), error: null }
  }
  const b: Record<string, unknown> = {
    select: () => b,
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b },
    neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return b },
    is: (c: string) => { filters.push((r) => r[c] == null); return b },
    in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return b },
    order: () => b,
    update: (s: Row) => { op = 'update'; set = s; return b },
    maybeSingle: () => { single = true; return b },
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
  }
  return b
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: (t: string) => query(t) }) }))

let seller: string | null = ME
let moderator: { zone: string } | null = null
vi.mock('@/lib/farmer-session', () => ({ getFarmerSessionFromRequest: () => (seller ? { farmerId: seller } : null) }))
vi.mock('@/lib/moderator-session', () => ({
  isModeratorRequest: () => !!moderator,
  getModeratorZone: () => moderator?.zone ?? null,
  getModeratorId: () => null,
}))

const farmerRoute = await import('@/app/api/farmer/quick-edit/route')
const modRoute = await import('@/app/api/moderator/quick-edit/route')
const farmerExcel = await import('@/app/api/farmer/quick-edit/excel/route')
const modExcel = await import('@/app/api/moderator/quick-edit/excel/route')
const { readXlsx, writeXlsx } = await import('@/lib/xlsx')

const req = (method: string, body?: unknown, qs = '') =>
  new NextRequest(`http://localhost/x${qs}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
const listing = (id: string) => db.produce_listings.find((l) => l.id === id)!
const harvest = (id: string) => db.harvests.find((h) => h.id === id)!

beforeEach(() => { seed(); seller = ME; moderator = null; beforeUpdate = null })

describe('seller quick edit', () => {
  // USE: the screen lists only my produce, with harvest stock where there is one.
  it('GET lists my produce only', async () => {
    const r = await farmerRoute.GET(req('GET'))
    const rows = (await r.json()).rows as Array<{ id: string; stock: number | null; harvestId: string | null }>
    expect(rows.map((x) => x.id).sort()).toEqual([L_LOOSE, L_HARVEST].sort())
    expect(rows.find((x) => x.id === L_HARVEST)).toMatchObject({ stock: 20, harvestId: H_NEW })
  })

  // USE: logged out = nothing.
  it('needs login', async () => {
    seller = null
    expect((await farmerRoute.GET(req('GET'))).status).toBe(401)
    expect((await farmerRoute.POST(req('POST', { changes: [{ id: L_LOOSE, price: 1 }] }))).status).toBe(401)
  })

  // USE: one save changes price on the produce and stock on the newest harvest.
  it('saves many rows; stock goes to the newest harvest', async () => {
    const r = await farmerRoute.POST(req('POST', { changes: [{ id: L_LOOSE, price: '45', stock: '0' }, { id: L_HARVEST, stock: '15.5' }] }))
    const results = (await r.json()).results as Array<{ id: string; ok: boolean; changed: boolean }>
    expect(results.every((x) => x.ok && x.changed)).toBe(true)
    expect(listing(L_LOOSE)).toMatchObject({ price_tier_1_price: 45, stock_qty: 0, status: 'sold_out' })
    expect(harvest(H_NEW).stock_qty).toBe(15.5)
    expect(harvest(H_OLD).stock_qty).toBe(3)
  })

  // USE: another seller's produce id in the list is refused and left untouched.
  it("cannot touch another seller's produce", async () => {
    const r = await farmerRoute.POST(req('POST', { changes: [{ id: L_OTHER, price: '1' }, { id: L_LOOSE, price: '41' }] }))
    const results = (await r.json()).results as Array<{ id: string; ok: boolean }>
    expect(results.find((x) => x.id === L_OTHER)?.ok).toBe(false)
    expect(listing(L_OTHER).price_tier_1_price).toBe(100)
    expect(listing(L_LOOSE).price_tier_1_price).toBe(41)
  })

  // USE: a bad row comes back with its own error; good rows still save.
  it('a bad row does not block the others', async () => {
    const r = await farmerRoute.POST(req('POST', { changes: [{ id: L_LOOSE, price: '-5' }, { id: L_HARVEST, price: '140' }] }))
    const results = (await r.json()).results as Array<{ id: string; ok: boolean; error?: { en: string } }>
    expect(results.find((x) => x.id === L_LOOSE)?.ok).toBe(false)
    expect(listing(L_LOOSE).price_tier_1_price).toBe(40)
    expect(listing(L_HARVEST).price_tier_1_price).toBe(140)
  })

  // USE: junk bodies are refused before anything is read.
  it('refuses an empty or malformed list', async () => {
    expect((await farmerRoute.POST(req('POST', { changes: [] }))).status).toBe(400)
    expect((await farmerRoute.POST(req('POST', { changes: [{ id: 'not-a-uuid' }] }))).status).toBe(400)
  })
})

describe('moderator quick edit', () => {
  // USE: parity — a moderator edits a farmer in their zone, never outside it.
  it('only for a farmer in the zone', async () => {
    moderator = { zone: 'tpg' }
    seller = null
    const ok = await modRoute.POST(req('POST', { changes: [{ id: L_LOOSE, price: '50' }] }, `?farmerId=${ME}`))
    expect(ok.status).toBe(200)
    expect(listing(L_LOOSE).price_tier_1_price).toBe(50)
    const no = await modRoute.POST(req('POST', { changes: [{ id: L_OTHER, price: '1' }] }, `?farmerId=${OTHER}`))
    expect(no.status).toBe(403)
    expect(listing(L_OTHER).price_tier_1_price).toBe(100)
  })

  // USE: naming my zone's farmer must not unlock another farmer's produce id.
  it("cannot reach another farmer's produce through a zone farmer", async () => {
    moderator = { zone: 'tpg' }
    const r = await modRoute.POST(req('POST', { changes: [{ id: L_OTHER, price: '1' }] }, `?farmerId=${ME}`))
    expect(((await r.json()).results as Array<{ ok: boolean }>)[0].ok).toBe(false)
    expect(listing(L_OTHER).price_tier_1_price).toBe(100)
  })

  it('needs a moderator login', async () => {
    expect((await modRoute.GET(req('GET', undefined, `?farmerId=${ME}`))).status).toBe(401)
  })
})

describe('Excel (part 2)', () => {
  // USE: the preview must check without writing anything.
  it('dryRun checks but saves nothing', async () => {
    const r = await farmerRoute.POST(req('POST', { dryRun: true, changes: [{ id: L_LOOSE, price: '45' }, { id: L_HARVEST, stock: '9' }] }))
    const results = (await r.json()).results as Array<{ ok: boolean; changed: boolean; row: { price: number; stock: number } }>
    expect(results[0]).toMatchObject({ ok: true, changed: true, row: { price: 45 } })
    expect(results[1]).toMatchObject({ ok: true, changed: true, row: { stock: 9 } })
    expect(listing(L_LOOSE).price_tier_1_price).toBe(40)
    expect(harvest(H_NEW).stock_qty).toBe(20)
  })

  // USE: the matching is remembered only when the save really happens.
  it('saves the import mapping on a real save only', async () => {
    const importMapping = { formats: { k: { name: 0, price: 5 } }, aliases: { tamato: L_LOOSE, junk: 'not-an-id' } }
    await farmerRoute.POST(req('POST', { dryRun: true, importMapping, changes: [{ id: L_LOOSE, price: '45' }] }))
    expect(db.farmers.find((f) => f.id === ME)!.import_mapping).toBeUndefined()
    await farmerRoute.POST(req('POST', { importMapping, changes: [{ id: L_LOOSE, price: '45' }] }))
    expect(db.farmers.find((f) => f.id === ME)!.import_mapping).toEqual({ formats: { k: { name: 0, price: 5 } }, aliases: { tamato: L_LOOSE } })
    const got = await (await farmerRoute.GET(req('GET'))).json()
    expect(got.importMapping.aliases).toEqual({ tamato: L_LOOSE })
  })

  // USE: the download is a real .xlsx with my produce and their Item IDs.
  it('downloads my produce as xlsx', async () => {
    const r = await farmerExcel.GET(req('GET'))
    expect(r.headers.get('content-type')).toContain('spreadsheetml')
    const [sheet] = readXlsx(Buffer.from(await r.arrayBuffer()))
    expect(sheet.name).toBe('Go Grameen')
    const ids = sheet.rows.slice(1).map((row) => row[0])
    expect(ids.sort()).toEqual([L_LOOSE, L_HARVEST].sort())
  })

  // USE: an upload comes back as plain sheets; a non-Excel file gets a clear 400.
  it('reads an uploaded file', async () => {
    const file = writeXlsx([{ name: 'Mine', rows: [['Item', 'Price'], ['Tomato', 50]] }])
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(file)]), 'mine.xlsx')
    const ok = await farmerExcel.POST(new NextRequest('http://localhost/x', { method: 'POST', body: form }))
    expect((await ok.json()).sheets).toEqual([{ name: 'Mine', rows: [['Item', 'Price'], ['Tomato', 50]] }])
    const bad = new FormData()
    bad.append('file', new Blob(['not excel']), 'x.xlsx')
    expect((await farmerExcel.POST(new NextRequest('http://localhost/x', { method: 'POST', body: bad }))).status).toBe(400)
  })

  // USE: a moderator downloads only a farmer of their zone.
  it('moderator download is zone-checked', async () => {
    moderator = { zone: 'tpg' }
    seller = null
    expect((await modExcel.GET(req('GET', undefined, `?farmerId=${ME}`))).status).toBe(200)
    expect((await modExcel.GET(req('GET', undefined, `?farmerId=${OTHER}`))).status).toBe(403)
    moderator = null
    expect((await modExcel.GET(req('GET', undefined, `?farmerId=${ME}`))).status).toBe(401)
    expect((await farmerExcel.GET(req('GET'))).status).toBe(401)
  })
})

describe('GoDhan button (part 3)', () => {
  // USE: only the account marked sheet_preset='godhan' gets the button.
  it('GET says which account has the GoDhan sheet', async () => {
    expect((await (await farmerRoute.GET(req('GET'))).json()).sheetPreset).toBe('godhan')
    seller = OTHER
    expect((await (await farmerRoute.GET(req('GET'))).json()).sheetPreset).toBe(null)
  })
})

// Audit fixes (2026-12-11): a stale screen / Excel file never overwrites a sale,
// and stock on older harvests can be cleared.
describe('quick edit — changes since the page was opened', () => {
  type R = { id: string; ok: boolean; changed: boolean; error?: { en: string }; warning?: { en: string }; row?: { stock: number; price: number; olderStock: number } }
  const post = async (changes: unknown[]) => (await (await farmerRoute.POST(req('POST', { changes }))).json()).results as R[]

  // USE: an order sold 2 kg after the seller opened the page → their old stock is refused, the sale stays.
  it('refuses stock when it moved since the seller saw it', async () => {
    harvest(H_NEW).stock_qty = 18
    const [r] = await post([{ id: L_HARVEST, stock: '25', expected: { stock: 20 } }])
    expect(r).toMatchObject({ ok: false, changed: false })
    expect(r.error?.en).toContain('changed since you opened')
    expect(r.row?.stock).toBe(18) // the screen gets the true value
    expect(harvest(H_NEW).stock_qty).toBe(18)
  })

  // USE: the order lands between our read and our write → compare-and-set misses, nothing overwritten.
  it('catches an order landing between load and write (stock)', async () => {
    beforeUpdate = () => { harvest(H_NEW).stock_qty = 17 }
    const [r] = await post([{ id: L_HARVEST, stock: '25', expected: { stock: 20 } }])
    expect(r.ok).toBe(false)
    expect(r.error?.en).toContain('changed just now')
    expect(harvest(H_NEW).stock_qty).toBe(17)
    expect(r.row?.stock).toBe(17)
  })

  // USE: another person changed the price in between → their price stays.
  it('catches a price change landing between load and write', async () => {
    beforeUpdate = () => { listing(L_LOOSE).price_tier_1_price = 42 }
    const [r] = await post([{ id: L_LOOSE, price: '45', expected: { price: 40 } }])
    expect(r.ok).toBe(false)
    expect(listing(L_LOOSE).price_tier_1_price).toBe(42)
    expect(r.row?.price).toBe(42)
  })

  // USE: two people typing the same new value is not a conflict.
  it('same new value as already saved is fine', async () => {
    listing(L_LOOSE).price_tier_1_price = 45
    const [r] = await post([{ id: L_LOOSE, price: '45', expected: { price: 40 } }])
    expect(r).toMatchObject({ ok: true, changed: false })
  })

  // USE: a seller's own sheet (no expected) is the truth, as before.
  it('without expected values the sheet still wins', async () => {
    harvest(H_NEW).stock_qty = 18
    const [r] = await post([{ id: L_HARVEST, stock: '25' }])
    expect(r.ok).toBe(true)
    expect(harvest(H_NEW).stock_qty).toBe(25)
  })

  // USE: the screen shows stock left on older harvests.
  it('GET reports stock on older harvests', async () => {
    const rows = (await (await farmerRoute.GET(req('GET'))).json()).rows as Array<{ id: string; stock: number; olderStock: number; olderCount: number }>
    expect(rows.find((x) => x.id === L_HARVEST)).toMatchObject({ stock: 20, olderStock: 3, olderCount: 1 })
    expect(rows.find((x) => x.id === L_LOOSE)).toMatchObject({ olderStock: 0, olderCount: 0 })
  })

  // USE: "Set older harvests to 0" → the new stock is all buyers can buy.
  it('clearOlder sets older harvests to 0', async () => {
    const [r] = await post([{ id: L_HARVEST, stock: '15', clearOlder: true }])
    expect(r).toMatchObject({ ok: true, changed: true })
    expect(harvest(H_NEW).stock_qty).toBe(15)
    expect(harvest(H_OLD).stock_qty).toBe(0)
    expect(r.row?.olderStock).toBe(0)
  })

  // USE: the preview never clears anything.
  it('dry run with clearOlder writes nothing', async () => {
    const r = await farmerRoute.POST(req('POST', { dryRun: true, changes: [{ id: L_HARVEST, stock: '15', clearOlder: true }] }))
    expect(((await r.json()).results as R[])[0].row?.olderStock).toBe(0)
    expect(harvest(H_OLD).stock_qty).toBe(3)
    expect(harvest(H_NEW).stock_qty).toBe(20)
  })

  // USE: more than 500 rows says so, not "Nothing to save".
  it('too many rows gets a clear message', async () => {
    const changes = Array.from({ length: 501 }, () => ({ id: L_LOOSE, price: '41' }))
    const r = await farmerRoute.POST(req('POST', { changes }))
    expect(r.status).toBe(400)
    expect((await r.json()).error).toMatch(/Too many rows|చాలా వరుసలు/)
  })
})
