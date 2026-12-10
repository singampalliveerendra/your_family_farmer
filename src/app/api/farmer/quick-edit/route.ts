import { NextRequest, NextResponse } from 'next/server'
import { requireSeller, svc } from '@/lib/sellerAuth'
import { applyQuickEdit, loadQuickEditRows, parseQuickEditChanges } from '@/lib/quickEditServer'
import { reqLang, tr } from '@/lib/serverLang'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Quick edit (2026-12-10): the logged-in seller's produce with price + stock
// (GET), and many changes saved at once (POST). Rules: src/lib/quickEdit.ts.

export async function GET(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  try {
    return NextResponse.json({ rows: await loadQuickEditRows(supabase, me.id) })
  } catch (e) {
    console.error('[YFF farmer/quick-edit GET] failed:', (e as Error).message)
    return NextResponse.json({ error: tr(reqLang(req), 'Could not load your produce.', 'మీ ఉత్పత్తులు లోడ్ కాలేదు.') }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  const changes = parseQuickEditChanges(await req.json().catch(() => null))
  if (!changes) return NextResponse.json({ error: tr(reqLang(req), 'Nothing to save.', 'సేవ్ చేయడానికి ఏమీ లేదు.') }, { status: 400 })
  try {
    return NextResponse.json({ results: await applyQuickEdit(supabase, me.id, changes) })
  } catch (e) {
    console.error('[YFF farmer/quick-edit POST] failed:', (e as Error).message)
    return NextResponse.json({ error: tr(reqLang(req), 'Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.') }, { status: 500 })
  }
}
