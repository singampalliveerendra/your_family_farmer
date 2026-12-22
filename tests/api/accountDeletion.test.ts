import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// "Delete my account" end to end against an in-memory Supabase: the buyer's
// own delete, the seller / rider / web requests, the moderator finishing them,
// and the closed-seller cookie being refused. The SQL functions themselves are
// stood in for by `rpcCalls` — they were dry-run on the staging database
// (inside a rolled-back transaction) on 2026-12-22.

type Row = Record<string, unknown>
const BUYER = 'c0000000-0000-4000-8000-000000000001'
const SELLER = 'f0000000-0000-4000-8000-000000000001'
const RIDER = 'r0000000-0000-4000-8000-000000000001'
const REQ = 'd0000000-0000-4000-8000-000000000001'

let db: Record<string, Row[]>
let rpcCalls: Array<{ fn: string; args: Row }>
let removed: Array<{ bucket: string; paths: string[] }>
let consumer: string | null
let seller: string | null
let rider: string | null
let moderator: { zone: string; id: string } | null
let passwordOk: boolean

function seed() {
  db = {
    consumers_auth: [{ id: BUYER, name: 'Lakshmi', phone: '9000000001', password_hash: 'h' }],
    farmers: [{
      id: SELLER, name: 'Ravi', phone: '9000000002', account_type: 'farmer', slug: 'ravi', region_slug: 'tpg',
      photo_url: 'https://x.supabase.co/storage/v1/object/public/farm-images/ravi/p.jpg',
    }],
    delivery_boys: [{ id: RIDER, name: 'Suresh', phone: '9000000003', zone: 'tpg', id_proof_path: 'proofs/suresh.jpg' }],
    orders: [],
    media: [{ farmer_id: SELLER, url: 'https://x.supabase.co/storage/v1/object/public/farm-images/ravi/g.jpg' }],
    account_deletion_requests: [],
  }
  rpcCalls = []
  removed = []
}

function query(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  let updateSet: Row | null = null
  let insertRow: Row | null = null
  let single = false
  const rows = () => (db[table] ??= [])

  const run = () => {
    if (insertRow) {
      const row: Row = { id: REQ, status: 'pending', created_at: '2026-12-22T10:00:00Z', ...insertRow }
      // The partial unique index: one pending request per (role, account_id).
      if (table === 'account_deletion_requests' && row.account_id
        && rows().some((r) => r.status === 'pending' && r.role === row.role && r.account_id === row.account_id)) {
        return { data: null, error: { code: '23505', message: 'duplicate key' } }
      }
      rows().push(row)
      return { data: null, error: null }
    }
    const hit = rows().filter((r) => filters.every((f) => f(r)))
    if (updateSet) {
      for (const r of hit) Object.assign(r, updateSet)
      return { data: hit, error: null }
    }
    if (single) return { data: hit[0] ? { ...hit[0] } : null, error: null }
    return { data: hit.map((r) => ({ ...r })), error: null }
  }

  const b: Record<string, unknown> = {
    select: () => b,
    order: () => b,
    limit: () => b,
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b },
    is: (c: string, v: unknown) => { filters.push((r) => (r[c] ?? null) === v); return b },
    in: (c: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[c])); return b },
    or: (expr: string) => {
      // only the shape the moderator list uses: region_slug.is.null,region_slug.eq.<zone>
      const zone = /region_slug\.eq\.([^,]+)/.exec(expr)?.[1]
      filters.push((r) => r.region_slug == null || r.region_slug === zone)
      return b
    },
    update: (s: Row) => { updateSet = s; return b },
    insert: (r: Row) => { insertRow = r; return b },
    maybeSingle: () => { single = true; return b },
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
  }
  return b
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (t: string) => query(t),
    rpc: async (fn: string, args: Row) => { rpcCalls.push({ fn, args }); return { data: {}, error: null } },
    storage: { from: (bucket: string) => ({ remove: async (paths: string[]) => { removed.push({ bucket, paths }); return { error: null } } }) },
  }),
}))
vi.mock('@/lib/session', () => ({
  getConsumerSessionFromRequest: () => (consumer ? { consumerId: consumer } : null),
  clearSessionCookie: (res: { headers: Headers }) => res.headers.append('set-cookie', 'yff_consumer=; Max-Age=0'),
}))
vi.mock('@/lib/farmer-session', () => ({ getFarmerSessionFromRequest: () => (seller ? { farmerId: seller } : null) }))
vi.mock('@/lib/rider-session', () => ({ getRiderSessionFromRequest: () => (rider ? { riderId: rider } : null) }))
vi.mock('@/lib/moderator-session', () => ({
  isModeratorRequest: () => !!moderator,
  getModeratorZone: () => moderator?.zone ?? null,
  getModeratorId: () => moderator?.id ?? null,
}))
vi.mock('@/lib/password', () => ({ verifyPassword: () => passwordOk }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => true }))

const buyerDelete = await import('@/app/api/consumer/account/delete/route')
const deletion = await import('@/app/api/account/deletion/route')
const modList = await import('@/app/api/moderator/deletions/route')
const modAct = await import('@/app/api/moderator/deletions/[id]/route')
const { requireSeller } = await import('@/lib/sellerAuth')

const req = (body?: unknown) =>
  new NextRequest('http://localhost/x', { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  seed()
  consumer = null; seller = null; rider = null; moderator = null; passwordOk = true
})

describe('buyer deletes their own account', () => {
  it('needs a login', async () => {
    expect((await buyerDelete.POST(req({ password: 'x' }))).status).toBe(401)
  })

  // USE: a phone left unlocked must not be enough to wipe the account.
  it('needs the right password', async () => {
    consumer = BUYER; passwordOk = false
    expect((await buyerDelete.POST(req({ password: 'nope' }))).status).toBe(403)
    expect((await buyerDelete.POST(req({}))).status).toBe(400)
    expect(rpcCalls).toHaveLength(0)
  })

  // USE: the farmer still needs the buyer's phone and address for an order in flight.
  it('is blocked by an open order — their own or a guest order on the same phone', async () => {
    consumer = BUYER
    db.orders.push({ consumer_id: null, buyer_aggregator_id: null, buyer_phone: '9000000001', status: 'approved', delivery_type: 'self_pickup' })
    const res = await buyerDelete.POST(req({ password: 'pw' }))
    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('1 order still in progress')
    expect(rpcCalls).toHaveLength(0)
  })

  it('finished orders do not block; the account is deleted and logged out', async () => {
    consumer = BUYER
    db.orders.push({ consumer_id: BUYER, status: 'approved', collected_at: '2026-12-01T00:00:00Z' }, { consumer_id: BUYER, status: 'cancelled' })
    const res = await buyerDelete.POST(req({ password: 'pw' }))
    expect(res.status).toBe(200)
    expect(rpcCalls).toEqual([{ fn: 'delete_buyer_account', args: { p_consumer_id: BUYER } }])
    expect(res.headers.get('set-cookie')).toContain('yff_consumer=;')
  })
})

describe('requests from the app', () => {
  it('seller request carries the account, its role and zone; pressing twice queues one', async () => {
    seller = SELLER
    expect((await deletion.POST(req({ as: 'seller', reason: 'stopped farming' }))).status).toBe(200)
    expect((await deletion.POST(req({ as: 'seller' }))).status).toBe(200)
    expect(db.account_deletion_requests).toHaveLength(1)
    expect(db.account_deletion_requests[0]).toMatchObject({ role: 'farmer', account_id: SELLER, phone: '9000000002', region_slug: 'tpg', source: 'app', reason: 'stopped farming' })
  })

  it('rider request; nobody logged in gets 401', async () => {
    expect((await deletion.POST(req({ as: 'rider' }))).status).toBe(401)
    rider = RIDER
    expect((await deletion.POST(req({ as: 'rider' }))).status).toBe(200)
    expect(db.account_deletion_requests[0]).toMatchObject({ role: 'rider', account_id: RIDER, region_slug: 'tpg' })
  })

  it('GET tells the page who is logged in and shows a pending request', async () => {
    consumer = BUYER; seller = SELLER
    db.account_deletion_requests.push({ role: 'farmer', account_id: SELLER, status: 'pending', created_at: '2026-12-22T10:00:00Z' })
    const j = await (await deletion.GET(req())).json()
    expect(j.buyer).toMatchObject({ name: 'Lakshmi', phone: '9000000001' })
    expect(j.seller).toMatchObject({ role: 'farmer', request: { status: 'pending' } })
    expect(j.rider).toBeNull()
  })
})

describe('the public web form', () => {
  // USE: a stranger must not learn whether a number is registered.
  it('answers the same for a known and an unknown phone, but matches the known one quietly', async () => {
    const a = await deletion.POST(req({ as: 'web', phone: '9000000002', role: 'farmer' }))
    const b = await deletion.POST(req({ as: 'web', phone: '9111111111', role: 'farmer' }))
    expect(await a.json()).toEqual(await b.json())
    expect(db.account_deletion_requests[0]).toMatchObject({ account_id: SELLER, region_slug: 'tpg', source: 'web' })
    expect(db.account_deletion_requests[1]).toMatchObject({ account_id: null, region_slug: null })
  })

  it('refuses a bad phone', async () => {
    expect((await deletion.POST(req({ as: 'web', phone: '123', role: 'buyer' }))).status).toBe(400)
  })
})

describe('moderator finishes a request', () => {
  const pending = (o: Row = {}) => ({
    id: REQ, role: 'farmer', account_id: SELLER, phone: '9000000002', name: 'Ravi', reason: null, source: 'app',
    region_slug: 'tpg', status: 'pending', note: null, created_at: '2026-12-22T10:00:00Z', handled_at: null, ...o,
  })

  it('needs a moderator, and only sees its own zone or no-zone requests', async () => {
    db.account_deletion_requests.push(pending(), pending({ id: 'other', region_slug: 'far' }), pending({ id: 'b', role: 'buyer', account_id: BUYER, region_slug: null }))
    expect((await modList.GET(req())).status).toBe(401)
    moderator = { zone: 'tpg', id: 'm1' }
    const j = await (await modList.GET(req())).json()
    expect(j.requests.map((r: Row) => r.id).sort()).toEqual(['b', REQ].sort())
    expect(j.requests.find((r: Row) => r.id === REQ)).toMatchObject({ account_found: true, open_count: 0 })
    // and cannot act on another zone's request by id
    expect((await modAct.POST(req({ action: 'complete' }), ctx('d0000000-0000-4000-8000-000000000009'))).status).toBe(404)
  })

  it('is blocked while the seller still has an open order', async () => {
    moderator = { zone: 'tpg', id: 'm1' }
    db.account_deletion_requests.push(pending())
    db.orders.push({ farmer_id: SELLER, status: 'pending' })
    const res = await modAct.POST(req({ action: 'complete' }), ctx(REQ))
    expect(res.status).toBe(409)
    expect(rpcCalls).toHaveLength(0)
    expect(db.account_deletion_requests[0].status).toBe('pending')
  })

  it('closes the seller, removes their photos, and keeps the request with the phone masked', async () => {
    moderator = { zone: 'tpg', id: 'm1' }
    db.account_deletion_requests.push(pending())
    expect((await modAct.POST(req({ action: 'complete' }), ctx(REQ))).status).toBe(200)
    expect(rpcCalls).toEqual([{ fn: 'close_seller_account', args: { p_farmer_id: SELLER } }])
    expect(removed).toEqual([{ bucket: 'farm-images', paths: ['ravi/p.jpg', 'ravi/g.jpg'] }])
    expect(db.account_deletion_requests[0]).toMatchObject({ status: 'done', phone: '******0002', name: null, handled_by: 'm1' })
    // already closed → second press is refused
    expect((await modAct.POST(req({ action: 'complete' }), ctx(REQ))).status).toBe(409)
  })

  it('deletes a rider and their ID proof', async () => {
    moderator = { zone: 'tpg', id: 'm1' }
    db.account_deletion_requests.push(pending({ role: 'rider', account_id: RIDER, phone: '9000000003' }))
    expect((await modAct.POST(req({ action: 'complete' }), ctx(REQ))).status).toBe(200)
    expect(rpcCalls[0].fn).toBe('delete_rider_account')
    expect(removed).toEqual([{ bucket: 'rider-id-proofs', paths: ['proofs/suresh.jpg'] }])
  })

  it('a web request with no matching account just closes', async () => {
    moderator = { zone: 'tpg', id: 'm1' }
    db.account_deletion_requests.push(pending({ role: 'buyer', account_id: null, phone: '9111111111', region_slug: null }))
    expect((await modAct.POST(req({ action: 'complete' }), ctx(REQ))).status).toBe(200)
    expect(rpcCalls).toHaveLength(0)
    expect(db.account_deletion_requests[0].note).toBe('No account found with this phone.')
  })

  // USE: a fake web request — the owner, called, says no. Must say why.
  it('reject needs a note', async () => {
    moderator = { zone: 'tpg', id: 'm1' }
    db.account_deletion_requests.push(pending())
    expect((await modAct.POST(req({ action: 'reject' }), ctx(REQ))).status).toBe(400)
    expect((await modAct.POST(req({ action: 'reject', note: 'owner says they did not ask' }), ctx(REQ))).status).toBe(200)
    expect(db.account_deletion_requests[0]).toMatchObject({ status: 'rejected', phone: '******0002' })
    expect(rpcCalls).toHaveLength(0)
  })
})

describe('a closed seller cannot come back with an old cookie', () => {
  it('requireSeller refuses the ~deleted- row, accepts a normal one', async () => {
    seller = SELLER
    expect(await requireSeller(req())).toEqual({ id: SELLER, account_type: 'farmer' })
    db.farmers[0].slug = '~deleted-f0000000'
    expect(await requireSeller(req())).toBeNull()
  })
})
