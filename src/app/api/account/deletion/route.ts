import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getConsumerSessionFromRequest } from '@/lib/session'
import { getFarmerSessionFromRequest } from '@/lib/farmer-session'
import { getRiderSessionFromRequest } from '@/lib/rider-session'
import { rateLimit } from '@/lib/rate-limit'
import {
  cleanText,
  isDeletedSellerSlug,
  isNotSetUp,
  NOT_SET_UP_MESSAGE,
  parseWebRequest,
  REASON_MAX,
  sellerRole,
  type DeletionRole,
} from '@/lib/accountDeletion'
import { findAccount } from '@/lib/accountDeletionServer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// The /delete-account page's API. Public on purpose (Google Play wants a web
// page where anyone can ask for deletion), so every branch checks its own
// session, and the web form never says whether an account exists.
//
// GET  → who is logged in here (buyer / seller / rider) and any open request.
// POST { as: 'seller' | 'rider', reason }           → request from the app
// POST { as: 'web', phone, role, name, reason }     → request from the form
// A buyer deletes at once instead: /api/consumer/account/delete.

function svc(): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

type Pending = { status: string; created_at: string } | null

async function pendingFor(supabase: SupabaseClient, role: DeletionRole, accountId: string): Promise<Pending> {
  const { data } = await supabase.from('account_deletion_requests')
    .select('status, created_at').eq('role', role).eq('account_id', accountId).eq('status', 'pending').maybeSingle()
  return (data as Pending) ?? null
}

type Seller = { id: string; name: string | null; phone: string | null; role: 'farmer' | 'aggregator'; region: string | null }
type Rider = { id: string; name: string | null; phone: string | null; region: string | null }

async function sellerOf(req: NextRequest, supabase: SupabaseClient): Promise<Seller | null> {
  const s = getFarmerSessionFromRequest(req)
  if (!s) return null
  const { data } = await supabase.from('farmers').select('id, name, phone, account_type, slug, region_slug').eq('id', s.farmerId).maybeSingle()
  const f = data as { id: string; name: string | null; phone: string | null; account_type: string | null; slug: string | null; region_slug: string | null } | null
  if (!f || isDeletedSellerSlug(f.slug)) return null
  return { id: f.id, name: f.name, phone: f.phone, role: sellerRole(f.account_type), region: f.region_slug }
}

async function riderOf(req: NextRequest, supabase: SupabaseClient): Promise<Rider | null> {
  const s = getRiderSessionFromRequest(req)
  if (!s) return null
  const { data } = await supabase.from('delivery_boys').select('id, name, phone, zone').eq('id', s.riderId).maybeSingle()
  const r = data as { id: string; name: string | null; phone: string | null; zone: string | null } | null
  return r ? { id: r.id, name: r.name, phone: r.phone, region: r.zone } : null
}

export async function GET(req: NextRequest) {
  const supabase = svc()
  const out: Record<string, unknown> = { buyer: null, seller: null, rider: null }

  const b = getConsumerSessionFromRequest(req)
  if (b) {
    const { data } = await supabase.from('consumers_auth').select('name, phone').eq('id', b.consumerId).maybeSingle()
    if (data) out.buyer = data
  }
  const seller = await sellerOf(req, supabase)
  if (seller) out.seller = { name: seller.name, phone: seller.phone, role: seller.role, request: await pendingFor(supabase, seller.role, seller.id) }
  const rider = await riderOf(req, supabase)
  if (rider) out.rider = { name: rider.name, phone: rider.phone, request: await pendingFor(supabase, 'rider', rider.id) }

  return NextResponse.json(out, { headers: { 'Cache-Control': 'no-store' } })
}

type NewRequest = {
  role: DeletionRole
  account_id: string | null
  phone: string
  name: string | null
  reason: string | null
  source: 'app' | 'web'
  region_slug: string | null
}

async function insertRequest(supabase: SupabaseClient, row: NewRequest): Promise<NextResponse> {
  const { error } = await supabase.from('account_deletion_requests').insert(row)
  // 23505 = this account already has a pending request: same answer as success.
  if (error && error.code !== '23505') {
    if (isNotSetUp(error)) return NextResponse.json({ error: NOT_SET_UP_MESSAGE }, { status: 503 })
    console.error('[YFF account/deletion] insert failed:', error.message)
    return NextResponse.json({ error: 'Could not send the request. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* handled below */ }
  const supabase = svc()
  const reason = cleanText(body.reason, REASON_MAX)

  if (body.as === 'seller') {
    const seller = await sellerOf(req, supabase)
    if (!seller) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
    return insertRequest(supabase, {
      role: seller.role, account_id: seller.id, phone: seller.phone ?? '', name: seller.name,
      reason, source: 'app', region_slug: seller.region,
    })
  }

  if (body.as === 'rider') {
    const rider = await riderOf(req, supabase)
    if (!rider) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
    return insertRequest(supabase, {
      role: 'rider', account_id: rider.id, phone: rider.phone ?? '', name: rider.name,
      reason, source: 'app', region_slug: rider.region,
    })
  }

  if (body.as === 'web') {
    const parsed = parseWebRequest(body)
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
    const { phone, role, name } = parsed.value
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    if (!rateLimit(`deletion-web:ip:${ip}`, 5, 60 * 60 * 1000) || !rateLimit(`deletion-web:phone:${phone}`, 3, 24 * 60 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 })
    }
    // Matched quietly: the moderator sees which account it is, the stranger
    // filling the form learns nothing about whether the number is registered.
    const account = await findAccount(supabase, role, phone, null)
    return insertRequest(supabase, {
      role, account_id: account?.id ?? null, phone, name, reason: parsed.value.reason,
      source: 'web', region_slug: account?.region ?? null,
    })
  }

  return NextResponse.json({ error: 'Unknown request.' }, { status: 400 })
}
