import { DEFAULT_DELIVERY_BASE_FEE, DEFAULT_DELIVERY_EXTRA_FEE } from '@/lib/delivery-fee'

/* The moderator-set numbers the cart shows before the buyer commits: platform
 * fee %, delivery base + per-extra-farmer charge, and the part-paid COD deposit
 * %. All four live on the single platform_settings row (id = 1).
 *
 * The cart used to read that row THREE times when it opened, one column group
 * per query. Now it is one read, shared for a few minutes across cart visits.
 * These are display values only: /api/orders/place re-reads them and is the
 * authority, so a copy a few minutes old can never change what is charged. */

export type CartSettings = {
  platformFeePercent: number
  deliveryBase: number
  deliveryExtra: number
  codDepositPercent: number
}

export const DEFAULT_CART_SETTINGS: CartSettings = {
  platformFeePercent: 0,
  deliveryBase: DEFAULT_DELIVERY_BASE_FEE,
  deliveryExtra: DEFAULT_DELIVERY_EXTRA_FEE,
  codDepositPercent: 0,
}

export const CART_SETTINGS_COLUMNS = 'fee_percent, delivery_base_fee, delivery_extra_fee, cod_deposit_percent'

type Row = Record<string, unknown> | null | undefined

/** Same rules the three separate reads had: a fee or deposit counts only when
 *  above 0; a delivery charge may be 0 (free) but a missing/bad one keeps the
 *  launch default. */
export function parseCartSettings(row: Row): CartSettings {
  const fee = Number(row?.fee_percent)
  const base = Number(row?.delivery_base_fee)
  const extra = Number(row?.delivery_extra_fee)
  const cod = Number(row?.cod_deposit_percent)
  const has = (k: string) => row?.[k] != null
  return {
    platformFeePercent: has('fee_percent') && Number.isFinite(fee) && fee > 0 ? fee : 0,
    deliveryBase: has('delivery_base_fee') && Number.isFinite(base) && base >= 0 ? base : DEFAULT_DELIVERY_BASE_FEE,
    deliveryExtra: has('delivery_extra_fee') && Number.isFinite(extra) && extra >= 0 ? extra : DEFAULT_DELIVERY_EXTRA_FEE,
    codDepositPercent: has('cod_deposit_percent') && Number.isFinite(cod) && cod > 0 ? cod : 0,
  }
}

type Result = { data: Row; error: { message: string } | null }
/** The one call this needs: select `columns` from platform_settings where id = 1. */
export type SettingsReader = (columns: string) => PromiseLike<Result>

/**
 * One read for all four. If it fails (a database where one column was never
 * migrated fails the WHOLE select), fall back to one read per column so the
 * columns that do exist still count, which is what the old separate reads gave.
 * The fallback costs nothing on a healthy database.
 */
export async function readCartSettings(read: SettingsReader): Promise<CartSettings> {
  return (await readWithStatus(read)).settings
}

async function readWithStatus(read: SettingsReader): Promise<{ settings: CartSettings; ok: boolean }> {
  const first = await Promise.resolve(read(CART_SETTINGS_COLUMNS)).catch(() => null)
  if (first && !first.error) return { settings: parseCartSettings(first.data), ok: true }
  const cols = CART_SETTINGS_COLUMNS.split(',').map((c) => c.trim())
  const parts = await Promise.all(cols.map((c) => Promise.resolve(read(c)).catch(() => null)))
  const merged: Record<string, unknown> = {}
  let ok = false
  for (const p of parts) if (p && !p.error) { ok = true; if (p.data) Object.assign(merged, p.data) }
  return { settings: parseCartSettings(merged), ok }
}

/** How long one read is reused across cart visits in the same app session. */
export const CART_SETTINGS_TTL_MS = 5 * 60_000

let memo: { at: number; promise: Promise<CartSettings> } | null = null

/** readCartSettings, shared: calls within the TTL get the same answer. */
export function cachedCartSettings(read: SettingsReader, now: number = Date.now()): Promise<CartSettings> {
  if (memo && now - memo.at < CART_SETTINGS_TTL_MS) return memo.promise
  const entry = { at: now, promise: Promise.resolve<CartSettings>(DEFAULT_CART_SETTINGS) }
  entry.promise = readWithStatus(read).then(({ settings, ok }) => {
    // A read that failed outright (offline) is not kept: the next cart visit
    // asks again instead of showing launch defaults for five minutes.
    if (!ok && memo === entry) memo = null
    return settings
  })
  memo = entry
  return entry.promise
}

/** Tests only. */
export function resetCartSettingsCache(): void {
  memo = null
}

/**
 * A stable key for "which farmers / produce are in the cart", for the cart's
 * per-farmer and per-produce lookups (cash on delivery, delivery mode).
 *
 * Those effects used to depend on the `items` array itself, which is a new
 * array on every cart change, so each +/- tap on a quantity re-ran both
 * Supabase queries even though no farmer or produce had changed. Keyed on this
 * instead, they run again only when a line is added or removed.
 */
export function idSetKey(ids: Array<string | null | undefined>): string {
  return [...new Set(ids.filter((v): v is string => !!v))].sort().join(',')
}
