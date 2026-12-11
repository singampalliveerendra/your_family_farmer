import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { farmerInModeratorZone, svc, UUID_RE } from '@/lib/sellerAuth'
import { isModeratorRequest } from '@/lib/moderator-session'
import { applyQuickEdit, loadImportMapping, loadQuickEditRows, loadSheetPreset, parseQuickEditChanges, parseQuickEditOptions, saveImportMapping, TOO_MANY_ROWS, tooManyChanges } from '@/lib/quickEditServer'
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
    const [rows, importMapping, sheetPreset] = await Promise.all([loadQuickEditRows(f.supabase, f.farmerId), loadImportMapping(f.supabase, f.farmerId), loadSheetPreset(f.supabase, f.farmerId)])
    return NextResponse.json({ rows, importMapping, sheetPreset })
  } catch (e) {
    console.error('[YFF moderator/quick-edit GET] failed:', (e as Error).message)
    return NextResponse.json({ error: tr(reqLang(req), 'Could not load the produce.', 'ఉత్పత్తులు లోడ్ కాలేదు.') }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const f = await farmerOf(req)
  if ('error' in f) return f.error
  const body = await req.json().catch(() => null)
  const changes = parseQuickEditChanges(body)
  const { dryRun, importMapping } = parseQuickEditOptions(body)
  if (!changes) {
    const msg = tooManyChanges(body) ? TOO_MANY_ROWS : { en: 'Nothing to save.', te: 'సేవ్ చేయడానికి ఏమీ లేదు.' }
    return NextResponse.json({ error: tr(reqLang(req), msg.en, msg.te) }, { status: 400 })
  }
  try {
    const results = await applyQuickEdit(f.supabase, f.farmerId, changes, dryRun)
    // The Excel upload's matching is remembered once the save is done.
    if (!dryRun && importMapping) await saveImportMapping(f.supabase, f.farmerId, importMapping)
    return NextResponse.json({ results })
  } catch (e) {
    console.error('[YFF moderator/quick-edit POST] failed:', (e as Error).message)
    return NextResponse.json({ error: tr(reqLang(req), 'Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.') }, { status: 500 })
  }
}
