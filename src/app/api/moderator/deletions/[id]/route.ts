import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { isModeratorRequest, getModeratorZone, getModeratorId } from '@/lib/moderator-session'
import { cleanText, isNotSetUp, maskPhone, NOT_SET_UP_MESSAGE, REASON_MAX } from '@/lib/accountDeletion'
import { completeRequest, type DeletionRequestRow } from '@/lib/accountDeletionServer'
import { UUID_RE } from '@/lib/sellerAuth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST /api/moderator/deletions/[id]  { action: 'complete' | 'reject', note? }
//
// complete → deletes the account (buyer, rider) or closes it (farmer,
//            aggregator: row kept for the orders, everything personal wiped).
//            Refused while orders / deliveries are still open.
// reject   → for a request that was not genuine (e.g. the owner, called on
//            the phone, says they never asked). Needs a note.
// Either way the request stays as proof, with the phone masked.
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!isModeratorRequest(req)) return NextResponse.json({ error: 'Moderator login required.' }, { status: 401 })
  const { id } = await ctx.params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Invalid request id.' }, { status: 400 })

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* handled below */ }
  const action = body.action
  const note = cleanText(body.note, REASON_MAX)
  if (action !== 'complete' && action !== 'reject') return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  if (action === 'reject' && !note) return NextResponse.json({ error: 'Write why this request is rejected.' }, { status: 400 })

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const { data, error } = await supabase.from('account_deletion_requests').select('*').eq('id', id).maybeSingle()
  if (error) {
    if (isNotSetUp(error)) return NextResponse.json({ error: NOT_SET_UP_MESSAGE }, { status: 503 })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  const request = data as DeletionRequestRow | null
  const zone = getModeratorZone(req)
  // Same visibility as the list: own zone, or no zone.
  if (!request || (request.region_slug !== null && request.region_slug !== zone)) {
    return NextResponse.json({ error: 'Request not found.' }, { status: 404 })
  }
  if (request.status !== 'pending') return NextResponse.json({ error: 'This request is already closed.' }, { status: 409 })

  const moderatorId = getModeratorId(req)

  if (action === 'reject') {
    const { error: upErr } = await supabase.from('account_deletion_requests').update({
      status: 'rejected', note, phone: maskPhone(request.phone), name: null,
      handled_at: new Date().toISOString(), handled_by: moderatorId,
    }).eq('id', id).eq('status', 'pending')
    if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  let outcome
  try {
    outcome = await completeRequest(supabase, request, moderatorId, note)
  } catch (e) {
    console.error('[YFF moderator/deletions] complete failed:', (e as Error).message)
    return NextResponse.json({ error: 'Could not check open orders. Please try again.' }, { status: 500 })
  }
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status })
  return NextResponse.json({ ok: true })
}
