import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { farmerInModeratorZone, svc, UUID_RE } from '@/lib/sellerAuth'
import { isModeratorRequest } from '@/lib/moderator-session'
import { applyQuickEdit, loadQuickEditRows, parseQuickEditChanges } from '@/lib/quickEditServer'
import { reqLang, tr } from '@/lib/serverLang'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Quick edit for a moderator (parity with /api/farmer/quick-edit): one farmer
// in the moderator's zone at a time, `?farmerId=` on both calls.

async function farmerOf(req: NextRequest): Promise<{ error: NextResponse } | { supabase: SupabaseClient; farmerId: string }> {
  if (!isModeratorRequest(req)) return { error: NextResponse.json({ error: 'Moderator login required.' }, { status: 401 }) }
  const farmerId = req.nextUrl.searchParams.get('farmerId') ?? ''
  const supabase = svc()
  if (!UUID_RE.test(farmerId) || !(await farmerInModeratorZone(supabase, req, farmerId))) {
    return { error: NextResponse.json({ error: tr(reqLang(req), 'Farmer not found in your region.', 'మీ ప్రాంతంలో ఈ రైతు కనబడలేదు.') }, { status: 403 }) }
  }
  return { supabase, farmerId }
}

export async function GET(req: NextRequest) {
  const f = await farmerOf(req)
  if ('error' in f) return f.error
  try {
    return NextResponse.json({ rows: await loadQuickEditRows(f.supabase, f.farmerId) })
  } catch (e) {
    console.error('[YFF moderator/quick-edit GET] failed:', (e as Error).message)
    return NextResponse.json({ error: tr(reqLang(req), 'Could not load the produce.', 'ఉత్పత్తులు లోడ్ కాలేదు.') }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const f = await farmerOf(req)
  if ('error' in f) return f.error
  const changes = parseQuickEditChanges(await req.json().catch(() => null))
  if (!changes) return NextResponse.json({ error: tr(reqLang(req), 'Nothing to save.', 'సేవ్ చేయడానికి ఏమీ లేదు.') }, { status: 400 })
  try {
    return NextResponse.json({ results: await applyQuickEdit(f.supabase, f.farmerId, changes) })
  } catch (e) {
    console.error('[YFF moderator/quick-edit POST] failed:', (e as Error).message)
    return NextResponse.json({ error: tr(reqLang(req), 'Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.') }, { status: 500 })
  }
}
