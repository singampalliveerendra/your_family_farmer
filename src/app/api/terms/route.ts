import { NextRequest, NextResponse } from 'next/server'
import { requireSeller, svc } from '@/lib/sellerAuth'
import { recordTerms } from '@/lib/termsServer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// The logged-in seller and the Terms of use.
// GET  → { accepted }   asked before the Add product form opens
// POST → accept them
export async function GET(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  const { data, error } = await supabase.from('farmers').select('terms_accepted_at').eq('id', me.id).maybeSingle()
  if (error) return NextResponse.json({ error: 'Could not check.' }, { status: 500 })
  return NextResponse.json(
    { accepted: !!(data as { terms_accepted_at?: string | null } | null)?.terms_accepted_at },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function POST(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  if (!(await recordTerms(supabase, 'farmers', me.id))) {
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
