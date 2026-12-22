import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getConsumerSessionFromRequest, clearSessionCookie } from '@/lib/session'
import { verifyPassword } from '@/lib/password'
import { rateLimit } from '@/lib/rate-limit'
import { deleteBuyer } from '@/lib/accountDeletionServer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST /api/consumer/account/delete  { password }
//
// A buyer deletes their own account, at once (Google Play's "Delete my
// account"). The password is asked again so a phone left unlocked on a table
// cannot do it. Open orders block it — the farmer still needs to reach the
// buyer for those. Past orders stay, without the buyer's details
// (delete_buyer_account in scripts/account-deletion-migration.sql).
export async function POST(req: NextRequest) {
  const session = getConsumerSessionFromRequest(req)
  if (!session) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })

  if (!rateLimit(`account-delete:${session.consumerId}`, 5, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many tries. Please wait 10 minutes.' }, { status: 429 })
  }

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* empty body → no password */ }
  const password = typeof body.password === 'string' ? body.password : ''
  if (!password) return NextResponse.json({ error: 'Enter your password.' }, { status: 400 })

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const { data: user } = await supabase
    .from('consumers_auth').select('id, phone, password_hash').eq('id', session.consumerId).maybeSingle()
  if (!user) {
    const res = NextResponse.json({ error: 'This account no longer exists.' }, { status: 404 })
    clearSessionCookie(res)
    return res
  }
  if (!verifyPassword(password, String(user.password_hash ?? ''))) {
    return NextResponse.json({ error: 'Wrong password.' }, { status: 403 })
  }

  let outcome
  try {
    outcome = await deleteBuyer(supabase, user.id, user.phone ?? null)
  } catch (e) {
    console.error('[YFF consumer/account/delete] open-order check failed:', (e as Error).message)
    return NextResponse.json({ error: 'Could not check your orders. Please try again.' }, { status: 500 })
  }
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status })

  const res = NextResponse.json({ ok: true })
  clearSessionCookie(res)
  return res
}
