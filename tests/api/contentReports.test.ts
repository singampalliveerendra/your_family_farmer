import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Report → moderator → hide, and the terms before a review, against an
// in-memory Supabase.

type Row = Record<string, unknown>
const SELLER = 'f0000000-0000-4000-8000-000000000001'
const OTHER = 'f0000000-0000-4000-8000-000000000002'
const PRODUCT = 'a0000000-0000-4000-8000-000000000001'
const FAR = 'a0000000-0000-4000-8000-000000000002'
const REVIEW = 'b0000000-0000-4000-8000-000000000001'
const ORDER_REVIEW = 'b0000000-0000-4000-8000-000000000003'
const BUYER = 'c0000000-0000-4000-8000-000000000001'
const ORDER = 'd0000000-0000-4000-8000-000000000001'

let db: Record<string, Row[]>
let missing: string[]
let moderator: { zone: string; id: string } | null
let consumer: string | null
let seller: string | null

function query(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  let set: Row | null = null
  let add: Row | null = null
  let one = false
  const run = () => {
    if (missing.includes(table)) return { data: null, error: { code: 'PGRST205', message: `Could not find the table 'public.${table}'` } }
    const rows = (db[table] ??= [])
    if (add) {
      const row: Row = { id: `e0000000-0000-4000-8000-00000000000${rows.length}`, created_at: `2026-12-31T10:00:0${rows.length}Z`, status: 'pending', handled_at: null, ...add }
      rows.push(row)
      return { data: one ? row : [row], error: null }
    }
    const hit = rows.filter((r) => filters.every((f) => f(r)))
    if (set) for (const r of hit) Object.assign(r, set)
    return { data: one ? hit[0] ?? null : hit, error: null }
  }
  const b: Record<string, unknown> = {
    select: () => b, order: () => b, limit: () => b,
    insert: (r: Row) => { add = r; return b },
    update: (r: Row) => { set = r; return b },
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b },
    neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return b },
    is: (c: string, v: unknown) => { filters.push((r) => (r[c] ?? null) === v); return b },
    in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return b },
    or: (s: string) => {
      const zone = s.match(/region_slug\.eq\.(\w+)/)![1]
      filters.push((r) => r.region_slug == null || r.region_slug === zone)
      return b
    },
    maybeSingle: () => { one = true; return b },
    single: () => { one = true; return b },
    then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
  }
  return b
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: query }) }))
vi.mock('@/lib/moderator-session', () => ({
  isModeratorRequest: () => !!moderator, getModeratorZone: () => moderator?.zone ?? 'tpg', getModeratorId: () => moderator?.id ?? null,
}))
vi.mock('@/lib/session', () => ({ getConsumerSessionFromRequest: () => (consumer ? { consumerId: consumer } : null) }))
vi.mock('@/lib/farmer-session', () => ({ getFarmerSessionFromRequest: () => (seller ? { farmerId: seller } : null) }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => true }))

const post = (body: unknown) => new NextRequest('http://x/api', { method: 'POST', body: JSON.stringify(body) })
const get = () => new NextRequest('http://x/api')

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://x'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'
  vi.spyOn(console, 'error').mockImplementation(() => {})
  missing = []
  moderator = { zone: 'tpg', id: 'm1' }
  consumer = BUYER
  seller = SELLER
  db = {
    farmers: [
      { id: SELLER, name: 'Ravi', slug: 'ravi', region_slug: 'tpg', account_type: 'farmer', rating_avg: 3, terms_accepted_at: null },
      { id: OTHER, name: 'Far', slug: 'far', region_slug: 'vizag', account_type: 'farmer' },
    ],
    produce_listings: [
      { id: PRODUCT, farmer_id: SELLER, name: 'Guava', description: 'Sweet', status: 'available', rating_avg: 1, review_count: 1 },
      { id: FAR, farmer_id: OTHER, name: 'Mango', description: null, status: 'available' },
    ],
    reviews: [
      { id: REVIEW, farmer_id: SELLER, reviewer_name: 'Bad', review_text: 'rude words', star_rating: 1, approved: true },
      { id: 'b0000000-0000-4000-8000-000000000002', farmer_id: SELLER, reviewer_name: 'Good', review_text: 'nice', star_rating: 5, approved: true },
    ],
    produce_reviews: [{ id: ORDER_REVIEW, farmer_id: SELLER, produce_listing_id: PRODUCT, reviewer_name: 'B', review_text: 'x', star_rating: 1, approved: true }],
    consumers_auth: [{ id: BUYER, terms_accepted_at: null }],
    orders: [{ id: ORDER, consumer_id: BUYER, produce_listing_id: PRODUCT, farmer_id: SELLER, buyer_name: 'Lakshmi', buyer_phone: '9000000001', status: 'declined' }],
    content_reports: [],
  }
})

describe('POST /api/reports', () => {
  it('saves it for the seller’s zone, with nothing about who sent it, and hides nothing', async () => {
    const { POST } = await import('@/app/api/reports/route')
    const r = await POST(post({ type: 'product', id: PRODUCT, reason: 'fake', details: 'not real' }))
    expect(r.status).toBe(200)
    expect(db.content_reports[0]).toMatchObject({ target_type: 'product', target_id: PRODUCT, region_slug: 'tpg', reason: 'fake', details: 'not real' })
    expect(Object.keys(db.content_reports[0]).filter((k) => /phone|name|consumer|ip/.test(k))).toEqual([])
    expect(db.produce_listings[0].status).toBe('available')
  })
  it('says no to a bad or unknown target', async () => {
    const { POST } = await import('@/app/api/reports/route')
    expect((await POST(post({ type: 'product', id: PRODUCT }))).status).toBe(400)
    expect((await POST(post({ type: 'product', id: REVIEW, reason: 'fake' }))).status).toBe(404)
  })
  it('answers clearly when the SQL has not been run', async () => {
    missing = ['content_reports']
    const { POST } = await import('@/app/api/reports/route')
    expect((await POST(post({ type: 'seller', id: SELLER, reason: 'other' }))).status).toBe(503)
  })
})

describe('moderator: reported content', () => {
  const report = async (type: string, id: string) => {
    const { POST } = await import('@/app/api/reports/route')
    expect((await POST(post({ type, id, reason: 'abusive' }))).status).toBe(200)
  }
  const act = async (body: Row) => (await import('@/app/api/moderator/content-reports/route')).POST(post(body))
  const list = async () => (await (await (await import('@/app/api/moderator/content-reports/route')).GET(get())).json()).items as Row[]

  it('needs a moderator', async () => {
    moderator = null
    const m = await import('@/app/api/moderator/content-reports/route')
    expect((await m.GET(get())).status).toBe(401)
    expect((await act({ type: 'product', id: PRODUCT, action: 'hide' })).status).toBe(401)
    expect(db.produce_listings[0].status).toBe('available')
  })
  it('shows only their own zone, one entry per thing', async () => {
    await report('product', PRODUCT); await report('product', PRODUCT); await report('product', FAR); await report('seller', SELLER)
    const items = await list()
    expect(items).toHaveLength(2)
    expect(items.find((i) => i.type === 'product')).toMatchObject({ count: 2, target: { title: 'Guava', seller: 'Ravi', visible: true } })
  })
  it('hides a product and closes its reports', async () => {
    await report('product', PRODUCT)
    expect(await (await act({ type: 'product', id: PRODUCT, action: 'hide' })).json()).toEqual({ ok: true, closed: 1 })
    expect(db.produce_listings[0].status).toBe('suspended')
    expect(db.content_reports[0]).toMatchObject({ status: 'hidden', handled_by: 'm1' })
  })
  it('cannot touch another zone', async () => {
    await report('product', FAR)
    expect((await act({ type: 'product', id: FAR, action: 'hide' })).status).toBe(404)
    expect((await act({ type: 'product', id: FAR, action: 'keep' })).status).toBe(404)
    expect(db.produce_listings[1].status).toBe('available')
    expect(db.content_reports[0].status).toBe('pending')
  })
  it('hiding a farm review takes its star out of the average, and it can come back', async () => {
    await report('farm_review', REVIEW)
    await act({ type: 'farm_review', id: REVIEW, action: 'hide' })
    expect(db.reviews[0].approved).toBe(false)
    expect(db.farmers[0]).toMatchObject({ rating_avg: 5, buyer_count: 1 })
    await act({ type: 'farm_review', id: REVIEW, action: 'show' })
    expect(db.reviews[0].approved).toBe(true)
    expect(db.farmers[0].rating_avg).toBe(3)
  })
  it('hiding the only product review clears the product’s stars', async () => {
    await report('product_review', ORDER_REVIEW)
    await act({ type: 'product_review', id: ORDER_REVIEW, action: 'hide' })
    expect(db.produce_listings[0]).toMatchObject({ rating_avg: null, review_count: 0 })
  })
  it('keep changes nothing but the report; a seller cannot be hidden here', async () => {
    await report('seller', SELLER)
    expect((await act({ type: 'seller', id: SELLER, action: 'hide' })).status).toBe(400)
    expect((await act({ type: 'seller', id: SELLER, action: 'keep' })).status).toBe(200)
    expect(db.content_reports[0].status).toBe('kept')
  })
  it('a report about something deleted can still be closed', async () => {
    await report('farm_review', REVIEW)
    db.reviews = []
    expect((await list())[0].target).toBeNull()
    expect((await act({ type: 'farm_review', id: REVIEW, action: 'hide' })).status).toBe(404)
    expect((await act({ type: 'farm_review', id: REVIEW, action: 'keep' })).status).toBe(200)
  })
})

describe('the terms come before a review', () => {
  const review = async (extra: Row = {}) => (await import('@/app/api/produce-reviews/route')).POST(post({ order_id: ORDER, star_rating: 4, ...extra }))
  it('asks an old buyer once, then remembers', async () => {
    const no = await review()
    expect(no.status).toBe(403)
    expect((await no.json()).code).toBe('terms_needed')
    expect(db.produce_reviews).toHaveLength(1)
    expect((await review({ accept_terms: true })).status).toBe(200)
    const first = db.consumers_auth[0].terms_accepted_at
    expect(first).toBeTruthy()
    db.produce_reviews = []
    expect((await review()).status).toBe(200)
    expect(db.consumers_auth[0].terms_accepted_at).toBe(first)
  })
  it('a farm review without the tick is refused', async () => {
    const { POST } = await import('@/app/api/reviews/route')
    const body = { farmer_id: SELLER, reviewer_name: 'A', reviewer_phone: '9000000009', star_rating: 5 }
    expect((await POST(post(body))).status).toBe(403)
    expect((await POST(post({ ...body, accept_terms: true }))).status).toBe(200)
  })
})

describe('/api/terms for sellers', () => {
  it('not accepted → accept → accepted', async () => {
    const { GET, POST } = await import('@/app/api/terms/route')
    expect(await (await GET(get())).json()).toEqual({ accepted: false })
    expect((await POST(post({}))).status).toBe(200)
    expect(await (await GET(get())).json()).toEqual({ accepted: true })
  })
  it('needs a login', async () => {
    seller = null
    const { GET, POST } = await import('@/app/api/terms/route')
    expect((await GET(get())).status).toBe(401)
    expect((await POST(post({}))).status).toBe(401)
  })
})
