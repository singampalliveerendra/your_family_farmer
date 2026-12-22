import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { isModeratorRequest, getModeratorZone } from '@/lib/moderator-session'
import { isNotSetUp, NOT_SET_UP_MESSAGE } from '@/lib/accountDeletion'
import {
  buyerOpenOrderCount,
  findAccount,
  riderOpenJobCount,
  sellerOpenOrderCount,
  type DeletionRequestRow,
} from '@/lib/accountDeletionServer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/moderator/deletions — "Delete my account" requests for this
// moderator: their zone's farmers / aggregators / riders, plus buyers and web
// requests that matched no zone (region_slug NULL — every moderator sees those).
// Pending ones come with whether the account exists and how much is still open,
// so the moderator knows before pressing Delete.
export async function GET(req: NextRequest) {
  if (!isModeratorRequest(req)) return NextResponse.json({ error: 'Moderator login required.' }, { status: 401 })
  const zone = getModeratorZone(req)
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

  const { data, error } = await supabase.from('account_deletion_requests')
    .select('id, role, account_id, phone, name, reason, source, region_slug, status, note, created_at, handled_at')
    .or(`region_slug.is.null,region_slug.eq.${zone}`)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) {
    if (isNotSetUp(error)) return NextResponse.json({ error: NOT_SET_UP_MESSAGE, requests: [] }, { status: 503 })
    console.error('[YFF moderator/deletions] list failed:', error.message)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const rows = (data ?? []) as DeletionRequestRow[]
  const requests = await Promise.all(rows.map(async (r) => {
    if (r.status !== 'pending') return { ...r, account_found: null, open_count: null }
    try {
      const account = await findAccount(supabase, r.role, r.phone, r.account_id)
      if (!account) return { ...r, account_found: false, open_count: 0 }
      const open = r.role === 'buyer'
        ? await buyerOpenOrderCount(supabase, account.id, r.phone)
        : r.role === 'rider'
          ? await riderOpenJobCount(supabase, account.id)
          : await sellerOpenOrderCount(supabase, account.id)
      return { ...r, account_found: true, open_count: open }
    } catch {
      return { ...r, account_found: null, open_count: null }
    }
  }))

  return NextResponse.json({ requests }, { headers: { 'Cache-Control': 'no-store' } })
}
