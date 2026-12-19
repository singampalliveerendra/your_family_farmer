import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'fs'
import type { SupabaseClient } from '@supabase/supabase-js'
import { syncHarvestUnit } from '@/lib/harvestUnit'

// "piece" fixed to "kg" still showed "₹80/piece · 10 piece left" to buyers,
// because harvests keep their own unit (2026-12-19).
function fakeDb(error: { message: string } | null = null) {
  const calls: Array<[string, ...unknown[]]> = []
  const chain = {
    update: (v: unknown) => { calls.push(['update', v]); return chain },
    eq: (c: string, v: unknown) => { calls.push(['eq', c, v]); return chain },
    neq: (c: string, v: unknown) => { calls.push(['neq', c, v]); return Promise.resolve({ error }) },
  }
  const db = { from: (t: string) => { calls.push(['from', t]); return chain } }
  return { db: db as unknown as SupabaseClient, calls }
}

describe('syncHarvestUnit', () => {
  it('sets every harvest of the produce to the new unit, keeping the numbers', async () => {
    const { db, calls } = fakeDb()
    await syncHarvestUnit(db, 'L1', 'kg')
    expect(calls).toEqual([
      ['from', 'harvests'],
      ['update', { unit: 'kg' }], // stock / quantity untouched
      ['eq', 'produce_listing_id', 'L1'],
      ['neq', 'unit', 'kg'],
    ])
  })
  it('does nothing without a unit', async () => {
    for (const u of [undefined, null, '', '  ', 5]) {
      const { db, calls } = fakeDb()
      await syncHarvestUnit(db, 'L1', u)
      expect(calls).toEqual([])
    }
  })
  it('a failure is logged, never thrown (the produce is already saved)', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { db } = fakeDb({ message: 'boom' })
    await expect(syncHarvestUnit(db, 'L1', 'kg')).resolves.toBeUndefined()
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})

describe('both edit routes sync the harvests (farmer / moderator parity)', () => {
  it('farmer: on every save that sends a unit — so Edit → Save repairs an old mismatch', () => {
    const src = readFileSync('src/app/api/farmer/update-listing/route.ts', 'utf8')
    expect(src).toContain("if (typeof cleanPayload.unit === 'string') {")
    expect(src).not.toContain('cleanPayload.unit !== existing.unit')
    expect(src).toContain('await syncHarvestUnit(supabaseAdmin, listingId, cleanPayload.unit)')
  })
  it('moderator: on every save, after the produce is saved', () => {
    const src = readFileSync('src/app/api/moderator/listings/[id]/route.ts', 'utf8')
    expect(src.indexOf('await syncHarvestUnit(supabase, id, unit)')).toBeGreaterThan(src.indexOf("console.error('[YFF moderator/listings PUT] update failed:'"))
  })
})
