import { describe, it, expect } from 'vitest'
import {
  cleanText,
  countOpenOrders,
  DELETED_SLUG_PREFIX,
  isDeletedSellerSlug,
  isDeletionRole,
  isNotSetUp,
  isOpenOrder,
  maskPhone,
  openOrdersMessage,
  parseWebRequest,
  REASON_MAX,
  sellerImagePaths,
  sellerRole,
  storagePathFromPublicUrl,
} from '@/lib/accountDeletion'

const NOW = '2026-12-22T10:00:00.000Z'
const BASE = 'https://abc.supabase.co/storage/v1/object/public/farm-images/'

describe('isOpenOrder — what blocks a deletion', () => {
  // USE: an order the farmer still has to fulfil or the buyer still has to
  // receive must keep the buyer's phone and address, or nobody can deliver it.
  it.each([
    ['pending (not yet accepted)', { status: 'pending' }],
    ['approved, not yet handed over', { status: 'approved', delivery_type: 'self_pickup' }],
    ['shipped by courier', { status: 'approved', delivery_type: 'courier', shipped_at: NOW }],
    ['rider on the way', { status: 'approved', delivery_type: 'home_delivery', delivery_status: 'out_for_delivery' }],
  ])('%s is open', (_l, o) => {
    expect(isOpenOrder(o)).toBe(true)
  })

  // USE: finished orders must NOT block, or nobody who ever bought could leave.
  it.each([
    ['collected with the code', { status: 'approved', collected_at: NOW }],
    ['received', { status: 'approved', received_at: NOW }],
    ['rider delivered', { status: 'approved', delivery_status: 'delivered' }],
    ['declined', { status: 'declined' }],
    ['cancelled', { status: 'cancelled' }],
  ])('%s is not open', (_l, o) => {
    expect(isOpenOrder(o)).toBe(false)
  })

  it('counts only the open ones, and copes with no list', () => {
    expect(countOpenOrders([{ status: 'pending' }, { status: 'cancelled' }, { status: 'approved', collected_at: NOW }])).toBe(1)
    expect(countOpenOrders(null)).toBe(0)
  })
})

describe('closed seller slug', () => {
  // USE: the marker requireSeller() checks. A real slug is [a-z0-9-] only, so
  // a farmer named "Deleted Ravi" (slug "deleted-ravi") must NOT be locked out.
  it('is recognised only with the ~ prefix', () => {
    expect(isDeletedSellerSlug(`${DELETED_SLUG_PREFIX}ce981d0d`)).toBe(true)
    expect(isDeletedSellerSlug('deleted-ravi')).toBe(false)
    expect(isDeletedSellerSlug('ravi-farm')).toBe(false)
    expect(isDeletedSellerSlug(null)).toBe(false)
  })

  it('matches the prefix the SQL writes', () => {
    // scripts/account-deletion-migration.sql: slug = '~deleted-' || left(id, 8)
    expect(DELETED_SLUG_PREFIX).toBe('~deleted-')
  })
})

describe('parseWebRequest — the public form', () => {
  it('takes a phone typed any way, a role, and optional name and reason', () => {
    const r = parseWebRequest({ phone: '+91 98765 43210', role: 'farmer', name: '  Ravi  ', reason: 'not farming now' })
    expect(r).toEqual({ ok: true, value: { phone: '9876543210', role: 'farmer', name: 'Ravi', reason: 'not farming now' } })
  })

  // USE: a garbage phone would queue a request nobody can call back.
  it('refuses a bad phone or an unknown role', () => {
    expect(parseWebRequest({ phone: '12345', role: 'buyer' }).ok).toBe(false)
    expect(parseWebRequest({ phone: '9876543210', role: 'moderator' }).ok).toBe(false)
    expect(parseWebRequest(null).ok).toBe(false)
  })

  it('cuts a long reason instead of refusing it', () => {
    const r = parseWebRequest({ phone: '9876543210', role: 'buyer', reason: 'x'.repeat(1000) })
    expect(r.ok && r.value.reason?.length).toBe(REASON_MAX)
  })
})

describe('small helpers', () => {
  it('roles', () => {
    expect(isDeletionRole('rider')).toBe(true)
    expect(isDeletionRole('admin')).toBe(false)
    expect(sellerRole('aggregator')).toBe('aggregator')
    expect(sellerRole(null)).toBe('farmer')
  })

  // USE: a finished request is proof it was done — never with the full number.
  it('masks a phone to its last four digits', () => {
    expect(maskPhone('9876543210')).toBe('******3210')
    expect(maskPhone('')).toBe('******')
  })

  it('cleanText squeezes spaces and returns null for empty', () => {
    expect(cleanText('  a   b ', 10)).toBe('a b')
    expect(cleanText('   ', 10)).toBeNull()
    expect(cleanText(42, 10)).toBeNull()
  })

  it('open-order messages name the count', () => {
    expect(openOrdersMessage(1, 'buyer')).toContain('1 order still')
    expect(openOrdersMessage(3, 'seller')).toContain('3 orders')
    expect(openOrdersMessage(2, 'rider')).toContain('2 delivery jobs')
  })

  // USE: before the migration runs, the routes must say "not set up", not 500.
  it('recognises a missing table or function', () => {
    expect(isNotSetUp({ code: '42P01' })).toBe(true)
    expect(isNotSetUp({ code: 'PGRST202', message: 'Could not find the function public.delete_buyer_account' })).toBe(true)
    expect(isNotSetUp({ code: '23505', message: 'duplicate key' })).toBe(false)
    expect(isNotSetUp(null)).toBe(false)
  })
})

describe('storage paths — photos removed with a closed seller', () => {
  it('reads the path inside the bucket', () => {
    expect(storagePathFromPublicUrl(`${BASE}farmers/abc/photo%201.jpg?v=2`, 'farm-images')).toBe('farmers/abc/photo 1.jpg')
  })

  // USE: never delete a file from another bucket or another site.
  it('ignores other buckets and other hosts', () => {
    expect(storagePathFromPublicUrl('https://abc.supabase.co/storage/v1/object/public/cargo-bills/x.jpg', 'farm-images')).toBeNull()
    expect(storagePathFromPublicUrl('https://example.com/a.jpg', 'farm-images')).toBeNull()
    expect(storagePathFromPublicUrl(null, 'farm-images')).toBeNull()
  })

  it('collects profile, certificate, QR and gallery photos once each', () => {
    const paths = sellerImagePaths(
      { photo_url: `${BASE}a.jpg`, cover_photo_url: `${BASE}b.jpg`, upi_qr_code_url: `${BASE}a.jpg`, story_quote: 'not a url' },
      [`${BASE}c.jpg`, null, 'https://example.com/d.jpg'],
    )
    expect(paths.sort()).toEqual(['a.jpg', 'b.jpg', 'c.jpg'])
  })
})
