import type { SupabaseClient } from '@supabase/supabase-js'
import {
  countOpenOrders,
  isNotSetUp,
  maskPhone,
  NOT_SET_UP_MESSAGE,
  OPEN_ORDER_COLUMNS,
  openOrdersMessage,
  sellerImagePaths,
  type DeletionRole,
} from '@/lib/accountDeletion'

/* The database half of "Delete my account". The rules are in accountDeletion.ts;
 * the wiping is in SQL (scripts/account-deletion-migration.sql). This file
 * finds the account, checks nothing is still in progress, removes the files
 * SQL cannot reach, and calls the right function. */

export type Outcome = { ok: true } | { ok: false; status: number; error: string }

const STILL_OPEN = ['pending', 'approved']

/** Orders of this buyer still in progress — their own, and guest orders placed
 *  with the same phone (the SQL wipes both, so both must be finished). */
export async function buyerOpenOrderCount(supabase: SupabaseClient, consumerId: string, phone: string | null): Promise<number> {
  const own = await supabase.from('orders').select(OPEN_ORDER_COLUMNS).eq('consumer_id', consumerId).in('status', STILL_OPEN)
  if (own.error) throw new Error(own.error.message)
  let rows = own.data ?? []
  if (phone) {
    const guest = await supabase.from('orders').select(OPEN_ORDER_COLUMNS)
      .is('consumer_id', null).is('buyer_aggregator_id', null).eq('buyer_phone', phone).in('status', STILL_OPEN)
    if (guest.error) throw new Error(guest.error.message)
    rows = rows.concat(guest.data ?? [])
  }
  return countOpenOrders(rows as never[])
}

/** A seller's orders still in progress: sales, and an aggregator's own buys. */
export async function sellerOpenOrderCount(supabase: SupabaseClient, farmerId: string): Promise<number> {
  const sales = await supabase.from('orders').select(OPEN_ORDER_COLUMNS).eq('farmer_id', farmerId).in('status', STILL_OPEN)
  if (sales.error) throw new Error(sales.error.message)
  const buys = await supabase.from('orders').select(OPEN_ORDER_COLUMNS).eq('buyer_aggregator_id', farmerId).in('status', STILL_OPEN)
  if (buys.error) throw new Error(buys.error.message)
  return countOpenOrders([...(sales.data ?? []), ...(buys.data ?? [])] as never[])
}

/** Deliveries this rider has taken and not finished. */
export async function riderOpenJobCount(supabase: SupabaseClient, riderId: string): Promise<number> {
  const { data, error } = await supabase.from('orders').select(OPEN_ORDER_COLUMNS).eq('delivery_boy_id', riderId).in('status', STILL_OPEN)
  if (error) throw new Error(error.message)
  return countOpenOrders((data ?? []) as never[])
}

async function rpc(supabase: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<Outcome> {
  const { error } = await supabase.rpc(fn, args)
  if (!error) return { ok: true }
  if (isNotSetUp(error)) return { ok: false, status: 503, error: NOT_SET_UP_MESSAGE }
  console.error(`[YFF account-deletion] ${fn} failed:`, error.message)
  return { ok: false, status: 500, error: 'Could not delete the account. Please try again.' }
}

/** Buyer: block on open orders, then delete. */
export async function deleteBuyer(supabase: SupabaseClient, consumerId: string, phone: string | null): Promise<Outcome> {
  const open = await buyerOpenOrderCount(supabase, consumerId, phone)
  if (open > 0) return { ok: false, status: 409, error: openOrdersMessage(open, 'buyer') }
  return rpc(supabase, 'delete_buyer_account', { p_consumer_id: consumerId })
}

/** Farmer / aggregator: block on open orders, remove their photos, anonymise. */
export async function closeSeller(supabase: SupabaseClient, farmerId: string): Promise<Outcome> {
  const open = await sellerOpenOrderCount(supabase, farmerId)
  if (open > 0) return { ok: false, status: 409, error: openOrdersMessage(open, 'seller') }

  const { data: farmer } = await supabase.from('farmers')
    .select('photo_url, cover_photo_url, pesticide_cert_url, business_cert_url, organic_certificate_url, upi_qr_code_url')
    .eq('id', farmerId).maybeSingle()
  const { data: media } = await supabase.from('media').select('url').eq('farmer_id', farmerId)
  const paths = sellerImagePaths(farmer as Record<string, unknown> | null, (media ?? []).map((m) => (m as { url?: string | null }).url))

  const done = await rpc(supabase, 'close_seller_account', { p_farmer_id: farmerId })
  // Files go after the rows: a failed SQL call must not leave a profile whose
  // photos are already gone. A file that fails to delete is only logged.
  if (done.ok && paths.length > 0) {
    const { error } = await supabase.storage.from('farm-images').remove(paths)
    if (error) console.error('[YFF account-deletion] farm-images cleanup failed:', error.message)
  }
  return done
}

/** Rider: block on open jobs, delete the row and the ID-proof photo. */
export async function deleteRider(supabase: SupabaseClient, riderId: string): Promise<Outcome> {
  const open = await riderOpenJobCount(supabase, riderId)
  if (open > 0) return { ok: false, status: 409, error: openOrdersMessage(open, 'rider') }
  const { data: rider } = await supabase.from('delivery_boys').select('id_proof_path').eq('id', riderId).maybeSingle()
  const done = await rpc(supabase, 'delete_rider_account', { p_rider_id: riderId })
  const proof = (rider as { id_proof_path?: string | null } | null)?.id_proof_path
  if (done.ok && proof) {
    const { error } = await supabase.storage.from('rider-id-proofs').remove([proof])
    if (error) console.error('[YFF account-deletion] rider-id-proofs cleanup failed:', error.message)
  }
  return done
}

export type DeletionRequestRow = {
  id: string
  role: DeletionRole
  account_id: string | null
  phone: string
  name: string | null
  reason: string | null
  source: 'app' | 'web'
  region_slug: string | null
  status: 'pending' | 'done' | 'rejected'
  note: string | null
  created_at: string
  handled_at: string | null
}

/** The account a request is about: its own id, else matched by phone + role
 *  (a web request). null when there is no such account. */
export async function findAccount(supabase: SupabaseClient, role: DeletionRole, phone: string, accountId: string | null): Promise<{ id: string; region: string | null } | null> {
  if (role === 'buyer') {
    const q = supabase.from('consumers_auth').select('id')
    const { data } = await (accountId ? q.eq('id', accountId) : q.eq('phone', phone)).maybeSingle()
    return data ? { id: (data as { id: string }).id, region: null } : null
  }
  if (role === 'rider') {
    const q = supabase.from('delivery_boys').select('id, zone')
    const { data } = await (accountId ? q.eq('id', accountId) : q.eq('phone', phone)).maybeSingle()
    const r = data as { id: string; zone?: string | null } | null
    return r ? { id: r.id, region: r.zone ?? null } : null
  }
  const q = supabase.from('farmers').select('id, region_slug, slug')
  const { data } = await (accountId ? q.eq('id', accountId) : q.eq('phone', phone).eq('account_type', role)).maybeSingle()
  const f = data as { id: string; region_slug?: string | null } | null
  return f ? { id: f.id, region: f.region_slug ?? null } : null
}

/** Moderator: finish a request. Deletes the account (if it still exists) and
 *  keeps the request as proof, with the phone masked. */
export async function completeRequest(supabase: SupabaseClient, req: DeletionRequestRow, moderatorId: string | null, note: string | null): Promise<Outcome> {
  if (req.status !== 'pending') return { ok: false, status: 409, error: 'This request is already closed.' }
  const account = await findAccount(supabase, req.role, req.phone, req.account_id)
  if (account) {
    const done = req.role === 'buyer'
      ? await deleteBuyer(supabase, account.id, req.phone)
      : req.role === 'rider'
        ? await deleteRider(supabase, account.id)
        : await closeSeller(supabase, account.id)
    if (!done.ok) return done
  }
  const { error } = await supabase.from('account_deletion_requests').update({
    status: 'done',
    phone: maskPhone(req.phone),
    name: null,
    note: note ?? (account ? null : 'No account found with this phone.'),
    handled_at: new Date().toISOString(),
    handled_by: moderatorId,
  }).eq('id', req.id)
  if (error) {
    console.error('[YFF account-deletion] request update failed:', error.message)
    return { ok: false, status: 500, error: 'The account was deleted, but the request could not be marked done. Refresh and try again.' }
  }
  return { ok: true }
}
