import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { sessionDecision, requireFarmerSession } from '@/lib/farmer-auth-client'

describe('sessionDecision', () => {
  it('a live cookie for the cached seller: use it', () => {
    expect(sessionDecision('f1', { kind: 'ok', farmer: { id: 'f1' } })).toEqual({ do: 'use', id: 'f1' })
  })

  it('a live cookie for a DIFFERENT seller (farmer + aggregator on one phone): re-seed', () => {
    expect(sessionDecision('f1', { kind: 'ok', farmer: { id: 'a9', slug: 'godhan' } }))
      .toEqual({ do: 'reseed', id: 'a9', slug: 'godhan' })
    expect(sessionDecision(null, { kind: 'ok', farmer: { id: 'f1' } }))
      .toEqual({ do: 'reseed', id: 'f1', slug: null })
  })

  it('no session: "expired" if this phone had one, else "required"', () => {
    expect(sessionDecision('f1', { kind: 'ok', farmer: null })).toEqual({ do: 'login', reason: 'expired' })
    expect(sessionDecision(null, { kind: 'ok', farmer: null })).toEqual({ do: 'login', reason: 'required' })
  })

  it('flaky 4G or a server error never logs a cached farmer out', () => {
    expect(sessionDecision('f1', { kind: 'network-error' })).toEqual({ do: 'use', id: 'f1' })
    expect(sessionDecision('f1', { kind: 'server-error' })).toEqual({ do: 'use', id: 'f1' })
    expect(sessionDecision(null, { kind: 'network-error' })).toEqual({ do: 'login', reason: 'required' })
  })
})

describe('requireFarmerSession', () => {
  let store: Record<string, string>
  let fetchMock: ReturnType<typeof vi.fn>
  let replace: ReturnType<typeof vi.fn>
  let reload: ReturnType<typeof vi.fn>

  beforeEach(() => {
    store = {}
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v },
      removeItem: (k: string) => { delete store[k] },
    })
    replace = vi.fn()
    reload = vi.fn()
    vi.stubGlobal('window', { location: { pathname: '/farmer/dashboard', search: '', replace, reload } })
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => { vi.unstubAllGlobals() })

  const answer = (farmer: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve({ farmer }) })

  it('with a cached id, the page gets it at once — it does not wait for the check', async () => {
    store.yff_farmer_id = 'f1'
    let release!: (v: unknown) => void
    fetchMock.mockReturnValue(new Promise((r) => { release = r }))
    // Resolves even though /api/auth/me has not answered yet.
    await expect(requireFarmerSession()).resolves.toBe('f1')
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.anything())
    release({ ok: true, json: () => Promise.resolve({ farmer: { id: 'f1' } }) })
    await new Promise((r) => setTimeout(r, 0))
    expect(replace).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })

  it('cached id but the cookie died: still sent to login, from the background check', async () => {
    store.yff_farmer_id = 'f1'
    fetchMock.mockReturnValue(answer(null))
    await requireFarmerSession()
    await new Promise((r) => setTimeout(r, 0))
    expect(replace).toHaveBeenCalledWith(expect.stringContaining('/farmer/login?reason=expired'))
  })

  it('cached id for another account: re-seeds and reloads', async () => {
    store.yff_farmer_id = 'f1'
    fetchMock.mockReturnValue(answer({ id: 'a9', slug: 'godhan' }))
    await requireFarmerSession()
    await new Promise((r) => setTimeout(r, 0))
    expect(store.yff_farmer_id).toBe('a9')
    expect(store.yff_farmer_slug).toBe('godhan')
    expect(reload).toHaveBeenCalled()
  })

  it('nothing cached: waits for the cookie, as before', async () => {
    fetchMock.mockReturnValue(answer({ id: 'f1', slug: 'ramu' }))
    await expect(requireFarmerSession()).resolves.toBe('f1')
    expect(store.yff_farmer_id).toBe('f1')
    expect(reload).not.toHaveBeenCalled()
  })
})
