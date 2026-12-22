import { normalizePhone } from '@/lib/phone'
import { orderBucket } from '@/lib/orderSearch'

/* "Delete my account" — the rules, with no database in them (2026-12-22).
 *
 * Google Play requires every app that lets people make an account to let them
 * delete it, from inside the app AND from a web page. Decided with the client:
 *   - a BUYER deletes their own account at once, unless an order is still open;
 *   - a FARMER, AGGREGATOR or RIDER sends a request, and a moderator finishes it
 *     at /moderator/deletions after their open orders / deliveries are closed
 *     (they can have live listings, plans and payouts in flight);
 *   - anyone who cannot log in sends the same request from /delete-account;
 *   - past orders stay for the farmer's records and refunds, with the person's
 *     name, phone, email and address wiped.
 *
 * The wiping itself is in SQL (scripts/account-deletion-migration.sql), one
 * transaction per account. The routes use this file to decide WHETHER. */

export const DELETION_ROLES = ['buyer', 'farmer', 'aggregator', 'rider'] as const
export type DeletionRole = (typeof DELETION_ROLES)[number]

export function isDeletionRole(v: unknown): v is DeletionRole {
  return typeof v === 'string' && (DELETION_ROLES as readonly string[]).includes(v)
}

/** A farmers row is a farmer or an aggregator. */
export function sellerRole(accountType: string | null | undefined): 'farmer' | 'aggregator' {
  return accountType === 'aggregator' ? 'aggregator' : 'farmer'
}

/* A closed seller keeps their farmers row (orders point at it) under this slug.
 * A real slug is only ever [a-z0-9-], so no living account can start with '~'.
 * requireSeller() treats it as logged out. */
export const DELETED_SLUG_PREFIX = '~deleted-'

export function isDeletedSellerSlug(slug: string | null | undefined): boolean {
  return typeof slug === 'string' && slug.startsWith(DELETED_SLUG_PREFIX)
}

type OrderLike = Parameters<typeof orderBucket>[0]

/** Still in progress: not yet accepted, accepted, or on its way. Same buckets
 *  the Orders pages show as "Active", so the buyer can see what blocks them. */
export function isOpenOrder(o: OrderLike): boolean {
  const b = orderBucket(o)
  return b === 'pending' || b === 'approved' || b === 'shipped'
}

export function countOpenOrders(orders: readonly OrderLike[] | null | undefined): number {
  return (orders ?? []).filter(isOpenOrder).length
}

/** The columns isOpenOrder() reads — select exactly these. */
export const OPEN_ORDER_COLUMNS = 'status, delivery_type, delivery_status, shipped_at, collected_at, received_at, delivered_at'

export const REASON_MAX = 300
export const NAME_MAX = 80

export function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.replace(/\s+/g, ' ').trim().slice(0, max)
  return t || null
}

export type WebRequest = { phone: string; role: DeletionRole; name: string | null; reason: string | null }

/** The public form on /delete-account, for someone who cannot log in. */
export function parseWebRequest(body: unknown): { ok: true; value: WebRequest } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const phone = normalizePhone(typeof b.phone === 'string' ? b.phone : '')
  if (!phone) return { ok: false, error: 'Enter the 10-digit phone number of the account.' }
  if (!isDeletionRole(b.role)) return { ok: false, error: 'Choose the type of account.' }
  return {
    ok: true,
    value: { phone, role: b.role, name: cleanText(b.name, NAME_MAX), reason: cleanText(b.reason, REASON_MAX) },
  }
}

/** What a finished request keeps as proof: never the whole number. */
export function maskPhone(phone: string | null | undefined): string {
  const d = String(phone ?? '').replace(/\D/g, '')
  return d.length >= 4 ? `******${d.slice(-4)}` : '******'
}

/** The object path inside a Supabase Storage bucket, from its public URL —
 *  so the route can delete the file. null when the URL is somewhere else. */
export function storagePathFromPublicUrl(url: string | null | undefined, bucket: string): string | null {
  if (!url) return null
  const marker = `/storage/v1/object/public/${bucket}/`
  const i = url.indexOf(marker)
  if (i < 0) return null
  const path = url.slice(i + marker.length).split(/[?#]/)[0]
  try {
    return decodeURIComponent(path) || null
  } catch {
    return null
  }
}

/** Every farm-images file a seller's profile and photo gallery point at. */
export function sellerImagePaths(
  farmer: Record<string, unknown> | null | undefined,
  mediaUrls: readonly (string | null | undefined)[] = [],
): string[] {
  const cols = ['photo_url', 'cover_photo_url', 'pesticide_cert_url', 'business_cert_url', 'organic_certificate_url', 'upi_qr_code_url']
  const urls = [...cols.map((c) => farmer?.[c] as string | null | undefined), ...mediaUrls]
  const paths = urls.map((u) => storagePathFromPublicUrl(u ?? null, 'farm-images')).filter((p): p is string => !!p)
  return [...new Set(paths)]
}

/** The message when open orders block a deletion. */
export function openOrdersMessage(n: number, who: 'buyer' | 'seller' | 'rider'): string {
  const s = n === 1 ? '' : 's'
  if (who === 'rider') return `This rider still has ${n} delivery job${s} in progress. Finish or hand them over first.`
  if (who === 'seller') return `This account still has ${n} order${s} in progress. Complete, decline or cancel them first.`
  return `You have ${n} order${s} still in progress. Wait until ${n === 1 ? 'it is' : 'they are'} completed, or cancel ${n === 1 ? 'it' : 'them'}, then try again.`
}

/** A missing table or function = the migration has not been run here yet. */
export function isNotSetUp(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false
  if (err.code === '42P01' || err.code === '42883' || err.code === 'PGRST202' || err.code === 'PGRST205') return true
  return /does not exist|could not find the (function|table)/i.test(err.message ?? '')
}

export const NOT_SET_UP_MESSAGE = 'Account deletion is not set up on this server yet. Please contact support.'
