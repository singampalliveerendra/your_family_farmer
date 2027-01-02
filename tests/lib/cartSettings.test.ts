import { describe, it, expect, beforeEach } from 'vitest'
import {
  CART_SETTINGS_COLUMNS, CART_SETTINGS_TTL_MS, DEFAULT_CART_SETTINGS,
  cachedCartSettings, idSetKey, parseCartSettings, readCartSettings, resetCartSettingsCache,
  type SettingsReader,
} from '@/lib/cartSettings'
import { DEFAULT_DELIVERY_BASE_FEE, DEFAULT_DELIVERY_EXTRA_FEE } from '@/lib/delivery-fee'

const ROW = { fee_percent: '5', delivery_base_fee: '30', delivery_extra_fee: '15', cod_deposit_percent: '10' }

/** A fake platform_settings reader that records every select it is asked for. */
function reader(row: Record<string, unknown>, opts: { missing?: string[]; offline?: boolean } = {}) {
  const calls: string[] = []
  const read: SettingsReader = async (columns) => {
    calls.push(columns)
    if (opts.offline) throw new Error('network')
    const cols = columns.split(',').map((c) => c.trim())
    const bad = cols.find((c) => opts.missing?.includes(c))
    if (bad) return { data: null, error: { message: `column platform_settings.${bad} does not exist` } }
    return { data: Object.fromEntries(cols.map((c) => [c, row[c]])), error: null }
  }
  return { read, calls }
}

describe('parseCartSettings', () => {
  it('reads all four numbers from the row', () => {
    expect(parseCartSettings(ROW)).toEqual({ platformFeePercent: 5, deliveryBase: 30, deliveryExtra: 15, codDepositPercent: 10 })
  })

  it('keeps the old per-field rules: fee/deposit only above 0, delivery may be free', () => {
    expect(parseCartSettings({ fee_percent: 0, delivery_base_fee: 0, delivery_extra_fee: 0, cod_deposit_percent: -3 }))
      .toEqual({ platformFeePercent: 0, deliveryBase: 0, deliveryExtra: 0, codDepositPercent: 0 })
  })

  it('a missing or junk value falls back to the launch defaults', () => {
    expect(parseCartSettings(null)).toEqual(DEFAULT_CART_SETTINGS)
    expect(parseCartSettings({ delivery_base_fee: 'abc', delivery_extra_fee: null })).toEqual({
      ...DEFAULT_CART_SETTINGS,
      deliveryBase: DEFAULT_DELIVERY_BASE_FEE,
      deliveryExtra: DEFAULT_DELIVERY_EXTRA_FEE,
    })
  })
})

describe('readCartSettings', () => {
  it('is ONE read of the row on a healthy database (it used to be three)', async () => {
    const { read, calls } = reader(ROW)
    expect(await readCartSettings(read)).toEqual(parseCartSettings(ROW))
    expect(calls).toEqual([CART_SETTINGS_COLUMNS])
  })

  it('an unmigrated column does not lose the other three', async () => {
    const { read, calls } = reader(ROW, { missing: ['cod_deposit_percent'] })
    expect(await readCartSettings(read)).toEqual({ platformFeePercent: 5, deliveryBase: 30, deliveryExtra: 15, codDepositPercent: 0 })
    expect(calls.length).toBe(5) // the combined read, then one per column
  })

  it('offline: launch defaults, no throw', async () => {
    const { read } = reader(ROW, { offline: true })
    expect(await readCartSettings(read)).toEqual(DEFAULT_CART_SETTINGS)
  })
})

describe('cachedCartSettings', () => {
  beforeEach(() => resetCartSettingsCache())

  it('reuses one read across cart visits within the TTL, then reads again', async () => {
    const { read, calls } = reader(ROW)
    await cachedCartSettings(read, 1_000)
    await cachedCartSettings(read, 1_000 + CART_SETTINGS_TTL_MS - 1)
    expect(calls.length).toBe(1)
    await cachedCartSettings(read, 1_000 + CART_SETTINGS_TTL_MS)
    expect(calls.length).toBe(2)
  })

  it('does not keep a failed (offline) read: the next visit asks again', async () => {
    const offline = reader(ROW, { offline: true })
    expect(await cachedCartSettings(offline.read, 1_000)).toEqual(DEFAULT_CART_SETTINGS)
    const online = reader(ROW)
    expect(await cachedCartSettings(online.read, 2_000)).toEqual(parseCartSettings(ROW))
    expect(online.calls.length).toBe(1)
  })
})

describe('idSetKey', () => {
  it('ignores order, duplicates and blanks, so quantity changes keep the same key', () => {
    expect(idSetKey(['b', 'a', 'b', null, '', undefined])).toBe('a,b')
    expect(idSetKey(['a', 'b'])).toBe(idSetKey(['b', 'a', 'a']))
    expect(idSetKey([])).toBe('')
  })
})
